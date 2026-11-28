const checkoutService = require("../services/checkoutService");
const { getDefaultProduct } = require("../config/products");

// Página de vendas do ebook
function renderLandingPage(req, res) {
  res.render("landing", { product: getDefaultProduct() });
}

// Página de checkout (formulário + Pix)
function renderCheckoutPage(req, res) {
  res.render("index", {
    product: getDefaultProduct(),
    sandboxTools: checkoutService.isSandboxToolsEnabled(),
  });
}

// Processa o pedido via API.
// Sem try/catch: no Express 5, erros de handlers async vão direto ao errorHandler.
async function createPayment(req, res) {
  const result = await checkoutService.processCheckout(req.validatedBody);
  res.status(201).json({
    success: true,
    message: "Pagamento gerado com sucesso!",
    data: result,
  });
}

// Consulta o status de um pagamento
async function getStatus(req, res) {
  const transaction = await checkoutService.getTransactionStatus(
    req.params.reference,
  );
  res.json({ success: true, data: transaction });
}

// Ferramenta de teste: simula a aprovação do pagamento (desativada em produção)
async function simulateApproval(req, res) {
  const transaction = await checkoutService.simulateApproval(
    req.params.reference,
  );
  res.json({ success: true, data: transaction });
}

module.exports = {
  renderLandingPage,
  renderCheckoutPage,
  createPayment,
  getStatus,
  simulateApproval,
};
