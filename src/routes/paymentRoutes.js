const express = require("express");
const { rateLimit } = require("express-rate-limit");
const paymentController = require("../controllers/paymentController");
const { validateCheckoutInput } = require("../middlewares/validateCheckout");
const { requireAuth, requireAuthPage } = require("../middlewares/session");

const router = express.Router();

const limitMessage = {
  success: false,
  error: {
    code: "RATE_LIMITED",
    message: "Muitas requisições. Aguarde um pouco e tente novamente.",
  },
};

const createLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

const statusLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: limitMessage,
});

router.get("/", paymentController.renderLandingPage);
router.get(
  "/checkout",
  requireAuthPage("/checkout"),
  paymentController.renderCheckoutPage,
);
router.get("/entrar", paymentController.renderLoginPage);
router.get("/cadastro", paymentController.renderRegisterPage);
router.get("/pedidos", requireAuthPage("/pedidos"), paymentController.renderOrdersPage);

router.post(
  "/api/payments",
  createLimiter,
  requireAuth,
  validateCheckoutInput,
  paymentController.createPayment,
);
router.get(
  "/api/me/payments",
  statusLimiter,
  requireAuth,
  paymentController.listMyPayments,
);
router.get(
  "/api/payments/:reference",
  statusLimiter,
  paymentController.getStatus,
);

router.post(
  "/api/payments/:reference/simulate-approval",
  statusLimiter,
  paymentController.simulateApproval,
);

module.exports = router;
