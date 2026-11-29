// JAVASCRIPT DA PÁGINA DE CHECKOUT (roda no NAVEGADOR, não no servidor)
//
// O que faz, em ordem:
//  1. Formata o CPF enquanto a pessoa digita (máscara).
//  2. Valida os campos antes de enviar (só para dar resposta rápida; o servidor valida de novo).
//  3. Envia a compra para POST /api/payments (só o id do produto + dados do cliente; o preço NUNCA vai daqui).
//  4. Mostra o código Pix e fica perguntando o status a cada 5 s (polling).
//  5. Quando vira "Pago": limpa os dados da tela. Se falha/expira: libera o formulário.
//  6. Botões: copiar o código Pix e (só fora de produção) simular a aprovação.
//
// Obs.: não há <script> dentro do HTML porque a política de segurança (CSP) bloqueia scripts inline.

// Espera a página terminar de carregar (DOMContentLoaded) para só então procurar os elementos.
document.addEventListener("DOMContentLoaded", () => {
  // Se esta página não tem o formulário de checkout, não faz nada (o mesmo arquivo poderia ser carregado em outra página).
  const form = document.getElementById("checkoutForm");
  if (!form) return;

  // ELEMENTOS da tela: guardamos referências para mexer neles depois (botões, caixa do Pix, selo de status, campo de CPF...).
  const submitBtn = document.getElementById("submitBtn");
  const formAlert = document.getElementById("formAlert");
  const pixContainer = document.getElementById("pixContainer");
  const pixTitle = document.getElementById("pixTitle");
  const pixCodeText = document.getElementById("pixCodeText");
  const copyBtn = document.getElementById("copyBtn");
  const copyFeedback = document.getElementById("copyFeedback");
  const statusBadge = document.getElementById("paymentStatus");
  const cpfInput = document.getElementById("customerDocument");
  // (o botão de simular só existe fora de produção; em produção o servidor nem o desenha)
  const simulateBtn = document.getElementById("simulateBtn"); // só existe fora de produção
  const newPurchaseBtn = document.getElementById("newPurchaseBtn");

  // CONSTANTES: campos do formulário, intervalo do polling (5 s) e tempo máximo de espera (15 min).
  // Só o CPF é digitado aqui; nome e e-mail vêm da conta logada.
  const FIELDS = ["customerDocument"];
  const POLL_INTERVAL_MS = 5000;
  const POLL_MAX_MS = 15 * 60 * 1000;

  // Texto amigável mostrado ao cliente para cada status que vem do servidor.
  const STATUS_LABELS = {
    PENDING: "Aguardando pagamento",
    PAID: "Pago",
    FAILED: "Falhou",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
  };
  // Status "finais": quando chega num deles, paramos de perguntar ao servidor.
  const FINAL_STATUSES = ["PAID", "FAILED", "EXPIRED", "CANCELED"];

  // ESTADO: o relógio do polling (para poder cancelar) e a referência do pedido atual.
  let pollTimer = null;
  let currentReference = null;

  // (seção) Funções pequenas de apoio: validar CPF e mostrar/limpar mensagens de erro.
  // ---------- Utilidades ----------

  // Valida o CPF pelos dígitos verificadores (igual ao servidor).
  // Passos: tira o que não é número; exige 11 dígitos e não aceita todos iguais; recalcula os 2 últimos dígitos e compara.
  function isValidCpf(value) {
    const cpf = value.replace(/\D/g, "");
    if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
    // Calcula um dígito verificador: soma cada dígito x um peso decrescente, multiplica por 10 e pega o resto da divisão por 11 (10 vira 0).
    const digit = (length) => {
      let sum = 0;
      for (let i = 0; i < length; i++) sum += Number(cpf[i]) * (length + 1 - i);
      const rest = (sum * 10) % 11;
      return rest === 10 ? 0 : rest;
    };
    return digit(9) === Number(cpf[9]) && digit(10) === Number(cpf[10]);
  }

  // Mostra uma mensagem de erro geral no topo do formulário (no lugar do alert() do navegador).
  function showAlert(message) {
    formAlert.textContent = message;
    formAlert.hidden = false;
  }

  // Apaga todas as mensagens de erro e tira a borda vermelha dos campos (antes de validar de novo).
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

  // Mostra o erro embaixo de UM campo, pinta a borda e marca aria-invalid (para leitores de tela). Devolve false se o campo não existe.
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

  // (seção) Máscara de CPF: transforma 52998224725 em 529.982.247-25 enquanto a pessoa digita.
  // ---------- Máscara de CPF (000.000.000-00) ----------

  // A cada tecla: 1) deixa só números (máx. 11); 2) coloca o 1º ponto; 3) coloca o 2º ponto; 4) coloca o traço antes dos 2 últimos.
  cpfInput.addEventListener("input", (e) => {
    let value = e.target.value.replace(/\D/g, "").slice(0, 11);
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d)/, "$1.$2");
    value = value.replace(/(\d{3})(\d{1,2})$/, "$1-$2");
    e.target.value = value;
  });

  // (seção) Reação ao status do pagamento: o que a tela mostra em cada situação.
  // ---------- Status do pagamento ----------

  // Libera o formulário para uma nova tentativa (usado quando o pagamento falha)
  // Libera o formulário de novo (usado quando o pagamento falhou) para a pessoa tentar outra vez.
  function unlockForm() {
    Array.from(form.elements).forEach((el) => (el.disabled = false));
    submitBtn.disabled = false;
    submitBtn.textContent = "Gerar Pagamento Pix";
  }

  // Atualiza a tela conforme o status recebido:
  //  PAID -> mensagem de sucesso, APAGA nome/e-mail/CPF, esconde o formulário e mostra "nova compra";
  //  FAILED/EXPIRED/CANCELED -> mensagem de erro, mantém os dados digitados e libera o formulário.
  function renderStatus(status) {
    statusBadge.textContent = STATUS_LABELS[status] || status;
    statusBadge.className = `status-badge status-${status.toLowerCase()}`;

    if (status === "PAID") {
      pixTitle.textContent = "Pagamento confirmado! Obrigado pela compra.";
      pixTitle.classList.remove("is-error");

      // Compra concluída: apaga os dados pessoais da tela e esconde o formulário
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

      // Mantém os dados digitados e permite gerar um novo Pix
      if (simulateBtn) simulateBtn.hidden = true;
      unlockForm();
    }
  }

  // Para o relógio do polling (se estiver rodando).
  function stopPolling() {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  // Consulta o status a cada 5s até virar um estado final (ou até 15 min)
  // POLLING: de 5 em 5 segundos pergunta ao servidor "e o pagamento?" (GET /api/payments/:reference).
  // Para quando o status for final ou depois de 15 minutos. Se a rede falhar, tenta de novo no próximo ciclo.
  // Analogia: é como perguntar "já chegou?" de tempos em tempos, porque ninguém avisa quando chega (não há webhook).
  function startPolling(reference) {
    const startedAt = Date.now();

    // Uma rodada de pergunta: busca o status, atualiza a tela e agenda a próxima rodada se ainda não terminou.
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

  // (seção) Botão "copiar código Pix".
  // ---------- Copiar código Pix ----------

  // Copia o código Pix para a área de transferência. Se o navegador não suportar a API moderna, usa o método antigo (select + execCommand).
  // Mostra "copiado" por 2,5 segundos.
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

  // (seção) Botão "Simular pagamento aprovado" (só aparece fora de produção).
  // ---------- Simular aprovação (apenas ambiente de testes) ----------

  // Só liga o clique se o botão existir.
  if (simulateBtn) {
    // Ao clicar: pede ao servidor para aprovar o pagamento no gateway (POST .../simulate-approval) e atualiza a tela com o novo status.
    // É necessário porque o sandbox do gateway não muda o status sozinho.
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

  // (seção) Envio do formulário: validar -> mandar ao servidor -> mostrar o Pix ou os erros.
  // ---------- Envio do formulário ----------

  // Ao enviar o formulário:
  //  1) evita o recarregamento da página; 2) limpa erros antigos; 3) lê os valores; 4) valida no navegador;
  //  5) POST /api/payments; 6) sucesso: mostra o Pix e começa o polling; erro: mostra as mensagens do servidor.
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearErrors();

    // Valores digitados. O CPF vai só com números (sem pontos nem traço).
    const values = {
      customerDocument: cpfInput.value.replace(/\D/g, ""),
    };

    // Validação rápida no navegador (o servidor valida de novo: é ele quem manda)
    let hasError = false;
    if (!isValidCpf(values.customerDocument)) {
      showFieldError("customerDocument", "CPF inválido.");
      hasError = true;
    }
    if (hasError) return;

    // O navegador envia só o ID do produto; preço e nome são decididos no servidor
    // O que vai ao servidor: só o ID do produto + dados do cliente. Preço e nome do produto são decididos lá (segurança).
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

      // Sessão expirada (ou logout em outra aba): volta ao login e retorna ao checkout depois.
      if (response.status === 401) {
        window.location.href = "/entrar?next=/checkout";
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

  // Ao sair da página, para o polling (não deixa o relógio rodando à toa).
  window.addEventListener("beforeunload", stopPolling);
});
