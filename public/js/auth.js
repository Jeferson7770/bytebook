// JAVASCRIPT DE LOGIN, CADASTRO E LOGOUT (roda no NAVEGADOR)
//
// O que faz:
//  - Botão "Sair": chama POST /api/auth/logout e volta para a página inicial.
//  - Formulário de login/cadastro: envia os dados para POST /api/auth/login ou /api/auth/register,
//    mostra os erros por campo e, se der certo, redireciona (o cookie de sessão é definido pelo servidor).
// Não há senha guardada aqui: o JavaScript só envia; quem guarda (como hash) é o servidor.

// Login, cadastro e logout. Sem scripts inline (a política de segurança do site bloqueia).
// IIFE: uma função que roda na hora e mantém as variáveis "privadas" (não poluem a página).
(function () {
  // Modo estrito: o JavaScript avisa sobre erros comuns em vez de ignorá-los.
  "use strict";

  // (seção) Botão "Sair" do cabeçalho (só existe quando há usuário logado).
  // ----- Sair -----
  // Procura o botão de sair na página.
  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    // Ao clicar: desativa o botão, pede ao servidor para encerrar a sessão e, dando certo ou não, volta para "/".
    logoutBtn.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } finally {
        window.location.href = "/";
      }
    });
  }

  // (seção) Formulário de login/cadastro (a mesma lógica serve para os dois).
  // ----- Menu da conta: fecha ao clicar fora ou apertar Esc -----
  const menu = document.querySelector(".user-menu");
  if (menu) {
    document.addEventListener("click", (event) => {
      if (!menu.contains(event.target)) menu.removeAttribute("open");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") menu.removeAttribute("open");
    });
  }

  // ----- Formulário de login / cadastro -----
  // Se a página não tem esse formulário (ex.: checkout), termina aqui.
  const form = document.getElementById("authForm");
  if (!form) return;

  // Elementos e dados do formulário: caixa de erro geral, botão, o modo ("login" ou "register") vindo do HTML e o texto original do botão.
  const alertBox = document.getElementById("formAlert");
  const submitBtn = document.getElementById("submitBtn");
  const mode = form.dataset.mode; // "login" ou "register"
  const defaultLabel = submitBtn.textContent;

  // Só aceita destinos internos conhecidos (evita redirecionamento para outro site)
  // Lista de destinos permitidos após o login. Qualquer outro valor é ignorado (evita "open redirect": mandar a pessoa para um site malicioso).
  const ALLOWED_NEXT = ["/pedidos", "/checkout", "/"];
  // Para onde ir depois do sucesso; se o valor não estiver na lista, vai para /pedidos.
  const next = ALLOWED_NEXT.includes(form.dataset.next) ? form.dataset.next : "/pedidos";

  // Apaga as mensagens de erro antigas e as bordas vermelhas.
  function clearErrors() {
    alertBox.hidden = true;
    alertBox.textContent = "";
    form.querySelectorAll(".field-error").forEach((el) => {
      el.hidden = true;
      el.textContent = "";
    });
    form.querySelectorAll("input").forEach((el) => el.classList.remove("invalid"));
  }

  // Mostra o erro embaixo de um campo específico. Devolve true se conseguiu mostrar (o campo existe).
  function showFieldError(field, message) {
    const input = form.elements[field];
    const error = document.getElementById(`error-${field}`);
    if (!input || !error) return false;
    input.classList.add("invalid");
    error.textContent = message;
    error.hidden = false;
    return true;
  }

  // Mostra uma mensagem de erro geral (caixa no topo do formulário).
  function showAlert(message) {
    alertBox.textContent = message;
    alertBox.hidden = false;
  }

  // Ao enviar: monta o corpo (e-mail, senha e, no cadastro, o nome), manda ao servidor e trata a resposta:
  //  sucesso -> redireciona; erro de campo -> mostra no campo; outro erro -> mostra a mensagem geral; sem rede -> aviso de conexão.
  // O bloco finally sempre reativa o botão.
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearErrors();

    const payload = { email: form.elements.email.value, password: form.elements.password.value };
    if (mode === "register") payload.name = form.elements.name.value;

    submitBtn.disabled = true;
    submitBtn.textContent = "Aguarde...";

    try {
      const response = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);

      if (response.ok) {
        window.location.href = next;
        return;
      }

      const error = body && body.error;
      let shown = false;
      if (error && Array.isArray(error.details)) {
        error.details.forEach((d) => {
          shown = showFieldError(d.field, d.message) || shown;
        });
      }
      if (!shown) {
        showAlert((error && error.message) || "Não foi possível concluir. Tente novamente.");
      }
    } catch (networkError) {
      showAlert("Sem conexão com o servidor. Verifique sua internet e tente novamente.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = defaultLabel;
    }
  });
})();
