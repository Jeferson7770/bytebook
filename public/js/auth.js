(function () {
  "use strict";

  const logoutBtn = document.getElementById("logoutBtn");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", async () => {
      logoutBtn.disabled = true;
      try {
        await fetch("/api/auth/logout", { method: "POST" });
      } finally {
        window.location.href = "/";
      }
    });
  }

  const menu = document.querySelector(".user-menu");
  if (menu) {
    document.addEventListener("click", (event) => {
      if (!menu.contains(event.target)) menu.removeAttribute("open");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") menu.removeAttribute("open");
    });
  }

  const form = document.getElementById("authForm");
  if (!form) return;

  const alertBox = document.getElementById("formAlert");
  const submitBtn = document.getElementById("submitBtn");
  const mode = form.dataset.mode;
  const defaultLabel = submitBtn.textContent;

  const ALLOWED_NEXT = ["/pedidos", "/checkout", "/"];
  const next = ALLOWED_NEXT.includes(form.dataset.next) ? form.dataset.next : "/pedidos";

  function clearErrors() {
    alertBox.hidden = true;
    alertBox.textContent = "";
    form.querySelectorAll(".field-error").forEach((el) => {
      el.hidden = true;
      el.textContent = "";
    });
    form.querySelectorAll("input").forEach((el) => el.classList.remove("invalid"));
  }

  function showFieldError(field, message) {
    const input = form.elements[field];
    const error = document.getElementById(`error-${field}`);
    if (!input || !error) return false;
    input.classList.add("invalid");
    error.textContent = message;
    error.hidden = false;
    return true;
  }

  function showAlert(message) {
    alertBox.textContent = message;
    alertBox.hidden = false;
  }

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
