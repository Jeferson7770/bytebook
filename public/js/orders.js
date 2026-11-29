(function () {
  "use strict";

  const LABELS = {
    PENDING: "Aguardando pagamento",
    PAID: "Pago",
    FAILED: "Falhou",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
  };

  document.querySelectorAll(".js-check").forEach((button) => {
    button.addEventListener("click", async () => {
      const item = button.closest(".order");
      const badge = item.querySelector('[data-role="badge"]');
      button.disabled = true;
      button.textContent = "Verificando...";

      try {
        const response = await fetch(`/api/payments/${encodeURIComponent(button.dataset.reference)}`);
        const body = await response.json();
        if (!response.ok) throw new Error();

        const status = body.data.status;
        badge.textContent = LABELS[status] || status;
        badge.className = `status-badge status-${status.toLowerCase()}`;

        if (status !== "PENDING") {
          button.remove();
          const pix = item.querySelector('[data-role="pix"]');
          if (pix) pix.remove();
        } else {
          button.disabled = false;
          button.textContent = "Verificar status";
        }
      } catch (error) {
        button.disabled = false;
        button.textContent = "Tentar novamente";
      }
    });
  });
})();
