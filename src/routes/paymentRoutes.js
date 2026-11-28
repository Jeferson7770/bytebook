const express = require("express");
const { rateLimit } = require("express-rate-limit");
const paymentController = require("../controllers/paymentController");
const { validateCheckoutInput } = require("../middlewares/validateCheckout");

const router = express.Router();

const limitMessage = {
  success: false,
  error: {
    code: "RATE_LIMITED",
    message: "Muitas requisições. Aguarde um pouco e tente novamente.",
  },
};

// Criar cobrança é a rota mais sensível: limite baixo
const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

// A tela consulta o status a cada poucos segundos: limite mais folgado
const statusLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

// Rota visual (Front-end com EJS)
router.get("/", paymentController.renderLandingPage);
router.get("/checkout", paymentController.renderCheckoutPage);

// Rotas da API
router.post(
  "/api/payments",
  createLimiter,
  validateCheckoutInput,
  paymentController.createPayment,
);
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
