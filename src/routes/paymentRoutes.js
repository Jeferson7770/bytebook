// ROTAS DE PÁGINAS E PAGAMENTOS (montadas em "/" no app.js)
// O que é: a "recepção" que liga cada endereço (URL) ao controller certo e aplica
// os limites de requisição. Tem dois grupos: páginas (HTML) e API (JSON).
// Quem usa: src/app.js.
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const paymentController = require("../controllers/paymentController");
const { validateCheckoutInput } = require("../middlewares/validateCheckout");
const { requireAuth, requireAuthPage } = require("../middlewares/session");

// Um Router é um "mini-app" só com as rotas deste assunto.
const router = express.Router();

// Resposta padrão quando alguém passa do limite (HTTP 429), no mesmo formato de
// erro do resto da API.
const limitMessage = {
  success: false,
  error: {
    code: "RATE_LIMITED",
    message: "Muitas requisições. Aguarde um pouco e tente novamente.",
  },
};

// Criar cobrança é a rota mais sensível: limite baixo
// Regra: 20 criações a cada 15 minutos por IP (evita spam de cobranças e abuso do gateway).
const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

// A tela consulta o status a cada poucos segundos: limite mais folgado
// Regra: 60 consultas por minuto por IP (a tela faz 12 por minuto, então sobra margem).
const statusLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

// ---------- Páginas (HTML) ----------
// Rota visual (Front-end com EJS)
router.get("/", paymentController.renderLandingPage);
// Checkout exige conta: sem login, vai para /entrar e volta para /checkout depois.
router.get(
  "/checkout",
  requireAuthPage("/checkout"),
  paymentController.renderCheckoutPage,
);
router.get("/entrar", paymentController.renderLoginPage);
router.get("/cadastro", paymentController.renderRegisterPage);
// "Meus pedidos" exige login: sem sessão, requireAuthPage redireciona para /entrar.
router.get("/pedidos", requireAuthPage("/pedidos"), paymentController.renderOrdersPage);

// ---------- API (JSON) ----------
// Rotas da API
// Ordem de execução: limitador -> validação (Zod) -> controller.
router.post(
  "/api/payments",
  createLimiter,
  requireAuth, // comprar exige estar logado
  validateCheckoutInput,
  paymentController.createPayment,
);
// Histórico do usuário logado (401 se não houver sessão)
router.get(
  "/api/me/payments",
  statusLimiter,
  requireAuth,
  paymentController.listMyPayments,
);
// Consulta de status por referência. Sem exigir login (a tela já consulta pela referência secreta REF-uuid),
// mas a referência é um UUID impossível de adivinhar e a resposta não traz dados pessoais.
router.get(
  "/api/payments/:reference",
  statusLimiter,
  paymentController.getStatus,
);

// Somente testes: simula aprovação no sandbox (responde 404 em produção)
router.post(
  "/api/payments/:reference/simulate-approval",
  statusLimiter,
  paymentController.simulateApproval,
);

module.exports = router;
