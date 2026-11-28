document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("checkoutForm");
  if (!form) return;

  const submitBtn = document.getElementById("submitBtn");
  const formAlert = document.getElementById("formAlert");
  const pixContainer = document.getElementById("pixContainer");
  const pixTitle = document.getElementById("pixTitle");
  const pixCodeText = document.getElementById("pixCodeText");
  const copyBtn = document.getElementById("copyBtn");
  const copyFeedback = document.getElementById("copyFeedback");
  const statusBadge = document.getElementById("paymentStatus");
  const cpfInput = document.getElementById("customerDocument");
  const simulateBtn = document.getElementById("simulateBtn"); // só existe fora de produção
  const newPurchaseBtn = document.getElementById("newPurchaseBtn");

  const FIELDS = ["customerName", "customerEmail", "customerDocument"];
  const POLL_INTERVAL_MS = 5000;
  const POLL_MAX_MS = 15 * 60 * 1000;

  const STATUS_LABELS = {
    PENDING: "Aguardando pagamento",
    PAID: "Pago",
    FAILED: "Falhou",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
  };
  const FINAL_STATUSES = ["PAID", "FAILED", "EXPIRED", "CANCELED"];

  let pollTimer = null;
  let currentReference = null;

  // ---------- Utilidades ----------

  function isValidCpf(value) {
    const cpf = value.replace(/\D/g, "");
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    const digit = (length) => {
      let sum = 0;
      for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
      const rest = (sum * 10) % 11;
      return rest === 10 ? 0 : rest;
    };
    return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
  }

  function showAlert(message) {
    formAlert.textContent = message;
    formAlert.hidden = false;
  }

  function clearErrors() {
    formAlert.hidden = true;
    formAlert.textContent = "";
    FIELDS.forEach((name) => {
      const input = document.getElementById(name);
      const error = document.getElementById(`error-${name}`);
      input.classList.remove("invalid");
      input.removeAttribute("aria-invalid");
      error.hidden = true;
      error.textContent = "";
    });
  }

  function showFieldError(name, message) {
    const input = document.getElementById(name);
    const error = document.getElementById(`error-${name}`);
    if (!input || !error) return false;
    input.classList.add("invalid");
    input.setAttribute("aria-invalid", "true");
    error.textContent = message;
    error.hidden = false;
    return true;
  }

  // ---------- Máscara de CPF (000.000.000-00) ----------

  cpfInput.addEventListener("input", (e) => {
    let value = e.target.value.replace(/\D/g, "").slice(0, 11);
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    e.target.value = value;
  });

  // ---------- Status do pagamento ----------

  // Libera o formulário para uma nova tentativa (usado quando o pagamento falha)
  function unlockForm() {
    Array.from(form.elements).forEach((el) => (el.disabled = false));
    submitBtn.disabled = false;
    submitBtn.textContent = "Gerar Pagamento Pix";
  }

  function renderStatus(status) {
    statusBadge.textContent = STATUS_LABELS[status] || status;
    statusBadge.className = `status-badge status-${status.toLowerCase()}`;

    if (status === "PAID") {
      pixTitle.textContent = "Pagamento confirmado! Obrigado pela compra.";
      pixTitle.classList.remove("is-error");

      // Compra concluída: apaga os dados pessoais da tela e esconde o formulário
      form.reset();
      form.hidden = true;
      const head = document.querySelector(".checkout-head");
      if (head) head.hidden = true;
      pixCodeText.value = "";
      if (simulateBtn) simulateBtn.hidden = true;
      if (newPurchaseBtn) newPurchaseBtn.hidden = false;
    } else if (status === "EXPIRED" || status === "FAILED" || status === "CANCELED") {
      pixTitle.textContent = "Não foi possível concluir este pagamento.";
      pixTitle.classList.add("is-error");

      // Mantém os dados digitados e permite gerar um novo Pix
      if (simulateBtn) simulateBtn.hidden = true;
      unlockForm();
    }
  }

  function stopPolling() {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  // Consulta o status a cada 5s até virar um estado final (ou até 15 min)
  function startPolling(reference) {
    const startedAt = Date.now();

    const poll = async () => {
      try {
        const response = await fetch(
          `/api/payments/${encodeURIComponent(reference)}`,
        );
        const body = await response.json();

        if (response.ok && body.success) {
          renderStatus(body.data.status);
          if (FINAL_STATUSES.includes(body.data.status)) return;
        }
      } catch (error) {
        // Falha de rede momentânea: tenta de novo no próximo ciclo
      }

      if (Date.now() - startedAt < POLL_MAX_MS) {
        pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
  }

  // ---------- Copiar código Pix ----------

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pixCodeText.value);
    } catch (error) {
      // Fallback para navegadores/contextos sem Clipboard API
      pixCodeText.select();
      document.execCommand("copy");
    }
    copyFeedback.hidden = false;
    setTimeout(() => {
      copyFeedback.hidden = true;
    }, 2500);
  });

  // ---------- Simular aprovação (apenas ambiente de testes) ----------

  if (simulateBtn) {
    simulateBtn.addEventListener("click", async () => {
      if (!currentReference) return;
      simulateBtn.disabled = true;
      try {
        const response = await fetch(
          `/api/payments/${encodeURIComponent(currentReference)}/simulate-approval`,
          { method: "POST" },
        );
        const body = await response.json();
        if (response.ok && body.success) {
          renderStatus(body.data.status);
          if (FINAL_STATUSES.includes(body.data.status)) {
            stopPolling();
            simulateBtn.hidden = true;
            return;
          }
        }
      } catch (error) {
        // Sem rede: o botão volta a ficar disponível abaixo
      }
      simulateBtn.disabled = false;
    });
  }

  // ---------- Envio do formulário ----------

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();

    const values = {
      customerName: document.getElementById("customerName").value.trim(),
      customerEmail: document.getElementById("customerEmail").value.trim(),
      customerDocument: cpfInput.value.replace(/\D/g, ""),
    };

    // Validação rápida no navegador (o servidor valida de novo: é ele quem manda)
    let hasError = false;
    if (values.customerName.length < 3) {
      showFieldError("customerName", "Informe o nome completo.");
      hasError = true;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.customerEmail)) {
      showFieldError("customerEmail", "Informe um e-mail válido.");
      hasError = true;
    }
    if (!isValidCpf(values.customerDocument)) {
      showFieldError("customerDocument", "CPF inválido.");
      hasError = true;
    }
    if (hasError) return;

    // O navegador envia só o ID do produto; preço e nome são decididos no servidor
    const payload = { productId: form.dataset.productId, ...values };

    submitBtn.disabled = true;
    submitBtn.textContent = "Gerando Pix...";

    try {
      const response = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = await response.json().catch(() => null);

      if (response.ok && body && body.success) {
        // Nova tentativa: volta a caixa do Pix ao estado inicial
        stopPolling();
        pixTitle.textContent = "Pix gerado com sucesso!";
        pixTitle.classList.remove("is-error");
        if (simulateBtn) {
          simulateBtn.hidden = false;
          simulateBtn.disabled = false;
        }

        pixCodeText.value = body.data.pixCode;
        currentReference = body.data.reference;

        // Trava o formulário para não gerar uma segunda cobrança sem querer
        Array.from(form.elements).forEach((el) => (el.disabled = true));
        submitBtn.textContent = "Pix gerado";

        // Depois de travar: se o status já for final, renderStatus limpa ou destrava
        renderStatus(body.data.status);
        pixContainer.hidden = false;
        pixContainer.scrollIntoView({ behavior: "smooth" });

        if (!FINAL_STATUSES.includes(body.data.status)) {
          startPolling(body.data.reference);
        }
        return;
      }

      // Erros de validação do servidor: mostra embaixo de cada campo
      const error = body && body.error;
      if (error && Array.isArray(error.details)) {
        error.details.forEach((d) => showFieldError(d.field, d.message));
      }
      showAlert(
        response.status === 429
          ? "Muitas tentativas. Aguarde um pouco e tente novamente."
          : (error && error.message) || "Erro ao gerar pagamento.",
      );
    } catch (error) {
      showAlert("Não foi possível conectar ao servidor. Verifique sua conexão.");
    } finally {
      if (!form.elements[0].disabled) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Gerar Pagamento Pix";
      }
    }
  });

  window.addEventListener("beforeunload", stopPolling);
});
