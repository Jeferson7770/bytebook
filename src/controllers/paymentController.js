// CONTROLLER DE PAGAMENTOS E PÁGINAS
// O que é: o "atendente" das páginas (/, /checkout, /entrar, /cadastro, /pedidos)
// e da API de pagamentos (/api/payments, /api/me/payments).
// O que faz: pega o que chegou na requisição, chama o checkoutService (regras de
// negócio) e devolve HTML (res.render) ou JSON (res.json).
// Quem usa: src/routes/paymentRoutes.js.
const checkoutService = require("../services/checkoutService");
const { getDefaultProduct } = require("../config/products");

// Página de vendas do ebook (GET /).
// Passa o produto do catálogo para a view mostrar nome, preço, capítulos etc.
function renderLandingPage(req, res) {
  res.render("landing", { product: getDefaultProduct() });
}

// ---------- Páginas de conta e histórico ----------

// Destinos permitidos depois do login. Qualquer outro valor é ignorado.
// Segurança: evita "open redirect" (alguém montar um link que, após o login,
// leva o usuário para um site malicioso).
const ALLOWED_NEXT = ["/pedidos", "/checkout", "/"];
// Devolve o "next" se estiver na lista; senão, usa /pedidos como padrão.
const safeNext = (value) => (ALLOWED_NEXT.includes(value) ? value : "/pedidos");

// Página de login (GET /entrar). Quem já está logado vai direto para o destino (next).
function renderLoginPage(req, res) {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render("login", { next: safeNext(req.query.next) });
}

// Página de cadastro (GET /cadastro). Mesma ideia do login.
function renderRegisterPage(req, res) {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render("register", { next: safeNext(req.query.next) });
}

// Página "Meus pedidos" (GET /pedidos).
// A rota usa requireAuthPage antes, então aqui req.user sempre existe.
// Busca só os pedidos do usuário logado e entrega para a view listar.
async function renderOrdersPage(req, res) {
  const orders = await checkoutService.listUserPayments(req.user.id);
  res.render("orders", { orders });
}

// Página de checkout (GET /checkout): formulário + área do Pix.
// "sandboxTools" diz se o botão "Simular pagamento aprovado" deve aparecer
// (só aparece fora de produção).
function renderCheckoutPage(req, res) {
  res.render("index", {
    product: getDefaultProduct(),
    sandboxTools: checkoutService.isSandboxToolsEnabled(),
  });
}

// ---------- API de pagamentos ----------

// POST /api/payments — cria um pagamento Pix.
// Sem try/catch: no Express 5, erros de handlers async vão direto ao errorHandler.
// req.validatedBody já passou pelo Zod (dados limpos e validados).
// A rota exige login (requireAuth), então req.user sempre existe aqui.
// O segundo argumento é o usuário da SESSÃO: nome, e-mail e id vêm da conta dele,
// nunca do corpo da requisição.
async function createPayment(req, res) {
  const result = await checkoutService.processCheckout(
    req.validatedBody,
    req.user,
  );
  res.status(201).json({
    success: true,
    message: "Pagamento gerado com sucesso!",
    data: result,
  });
}

// GET /api/payments/:reference — consulta o status de um pagamento.
// É o que a tela chama a cada 5 segundos (polling).
async function getStatus(req, res) {
  const transaction = await checkoutService.getTransactionStatus(
    req.params.reference,
  );
  res.json({ success: true, data: transaction });
}

// GET /api/me/payments — histórico de compras do usuário logado.
async function listMyPayments(req, res) {
  const payments = await checkoutService.listUserPayments(req.user.id);
  res.json({ success: true, data: payments });
}

// POST /api/payments/:reference/simulate-approval
// Ferramenta de teste: simula a aprovação do pagamento.
// Em produção o service responde 404 (a função fica desativada).
async function simulateApproval(req, res) {
  const transaction = await checkoutService.simulateApproval(
    req.params.reference,
  );
  res.json({ success: true, data: transaction });
}

module.exports = {
  renderLandingPage,
  renderCheckoutPage,
  renderLoginPage,
  renderRegisterPage,
  renderOrdersPage,
  listMyPayments,
  createPayment,
  getStatus,
  simulateApproval,
};
