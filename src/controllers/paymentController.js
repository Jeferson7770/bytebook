const checkoutService = require("../services/checkoutService");
const { getDefaultProduct } = require("../config/products");

function renderLandingPage(req, res) {
  res.render("landing", { product: getDefaultProduct() });
}

const ALLOWED_NEXT = ["/pedidos", "/checkout", "/"];
const safeNext = (value) => (ALLOWED_NEXT.includes(value) ? value : "/pedidos");

function renderLoginPage(req, res) {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render("login", { next: safeNext(req.query.next) });
}

function renderRegisterPage(req, res) {
  if (req.user) return res.redirect(safeNext(req.query.next));
  res.render("register", { next: safeNext(req.query.next) });
}

async function renderOrdersPage(req, res) {
  const orders = await checkoutService.listUserPayments(req.user.id);
  res.render("orders", { orders });
}

function renderCheckoutPage(req, res) {
  res.render("index", {
    product: getDefaultProduct(),
    sandboxTools: checkoutService.isSandboxToolsEnabled(),
  });
}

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

async function getStatus(req, res) {
  const transaction = await checkoutService.getTransactionStatus(
    req.params.reference,
  );
  res.json({ success: true, data: transaction });
}

async function listMyPayments(req, res) {
  const payments = await checkoutService.listUserPayments(req.user.id);
  res.json({ success: true, data: payments });
}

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
