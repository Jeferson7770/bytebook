// JAVASCRIPT DA PÁGINA "MEUS PEDIDOS" (roda no NAVEGADOR)
//
// A lista de pedidos já vem pronta do servidor (EJS). Este arquivo só dá vida ao botão "Verificar status"
// dos pedidos pendentes: consulta o servidor e atualiza o selo na hora, sem recarregar a página.

// Página "Meus pedidos": botão para atualizar o status de pagamentos pendentes.
// IIFE: roda na hora e mantém as variáveis privadas.
(function () {
  "use strict";

  // Texto amigável para cada status (igual ao do checkout).
  const LABELS = {
    PENDING: "Aguardando pagamento",
    PAID: "Pago",
    FAILED: "Falhou",
    EXPIRED: "Expirado",
    CANCELED: "Cancelado",
  };

  // Para cada botão "Verificar status" da página, liga um clique.
  document.querySelectorAll(".js-check").forEach((button) => {
    // Ao clicar: 1) trava o botão e mostra "Verificando..."; 2) GET /api/payments/:reference;
    //  3) atualiza o texto e a cor do selo; 4) se o pedido já não está pendente, remove o botão e o código Pix;
    //  5) se ainda pendente, destrava o botão; se deu erro, mostra "Tentar novamente".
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
