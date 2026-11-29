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
  const simulateBtn = document.getElementById("simulateBtn");
  const newPurchaseBtn = document.getElementById("newPurchaseBtn");

  const FIELDS = ["customerDocument"];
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

  cpfInput.addEventListener("input", (e) => {
    let value = e.target.value.replace(/\D/g, "").slice(0, 11);
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    e.target.value = value;
  });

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

      form.querySelectorAll("input").forEach((input) => {
        input.value = "";
      });
      form.hidden = true;
      const head = document.querySelector(".checkout-head");
      if (head) head.hidden = true;
      pixCodeText.value = "";
      if (simulateBtn) simulateBtn.hidden = true;
      if (newPurchaseBtn) newPurchaseBtn.hidden = false;
    } else if (status === "EXPIRED" || status === "FAILED" || status === "CANCELED") {
      pixTitle.textContent = "Não foi possível concluir este pagamento.";
      pixTitle.classList.add("is-error");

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
      }

      if (Date.now() - startedAt < POLL_MAX_MS) {
        pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
      }
    };

    pollTimer = setTimeout(poll, POLL_INTERVAL_MS);
  }

  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(pixCodeText.value);
    } catch (error) {
      pixCodeText.select();
      document.execCommand("copy");
    }
    copyFeedback.hidden = false;
    setTimeout(() => {
      copyFeedback.hidden = true;
    }, 2500);
  });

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
      }
      simulateBtn.disabled = false;
    });
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();

    const values = {
      customerDocument: cpfInput.value.replace(/\D/g, ""),
    };

    let hasError = false;
    if (!isValidCpf(values.customerDocument)) {
      showFieldError("customerDocument", "CPF inválido.");
      hasError = true;
    }
    if (hasError) return;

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
        stopPolling();
        pixTitle.textContent = "Pix gerado com sucesso!";
        pixTitle.classList.remove("is-error");
        if (simulateBtn) {
          simulateBtn.hidden = false;
          simulateBtn.disabled = false;
        }

        pixCodeText.value = body.data.pixCode;
        currentReference = body.data.reference;

        Array.from(form.elements).forEach((el) => (el.disabled = true));
        submitBtn.textContent = "Pix gerado";

        renderStatus(body.data.status);
        pixContainer.hidden = false;
        pixContainer.scrollIntoView({ behavior: "smooth" });

        if (!FINAL_STATUSES.includes(body.data.status)) {
          startPolling(body.data.reference);
        }
        return;
      }

      if (response.status === 401) {
        window.location.href = "/entrar?next=/checkout";
        return;
      }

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
