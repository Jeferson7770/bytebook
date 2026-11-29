// ROTAS DE AUTENTICAÇÃO (montadas em /api/auth no app.js)
// O que é: a "recepção" que liga cada endereço ao passo certo, na ordem:
// limite de tentativas -> validação -> controller.
// Endereços: POST /register, POST /login, POST /logout, GET /me.
// Quem usa: src/app.js (app.use("/api/auth", authRoutes)).
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const authController = require("../controllers/authController");
const { validateRegister, validateLogin } = require("../middlewares/validateAuth");
const { requireAuth } = require("../middlewares/session");

// Um Router é um "mini-app" só com as rotas deste assunto.
const router = express.Router();

// Limite para tentativas de login/cadastro (dificulta adivinhar senhas por força bruta)
// Regra: no máximo 20 requisições a cada 15 minutos por IP. Passou disso, o
// servidor responde 429 com a mensagem abaixo.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      code: "RATE_LIMITED",
      message: "Muitas tentativas. Aguarde alguns minutos e tente novamente.",
    },
  },
});

// A ordem dos argumentos é a ordem de execução: limitador -> validador -> controller.
router.post("/register", authLimiter, validateRegister, authController.register);
router.post("/login", authLimiter, validateLogin, authController.login);
// Logout não precisa de limite nem de validação (não recebe dados).
router.post("/logout", authController.logout);
// "me" exige estar logado: requireAuth responde 401 se não houver sessão.
router.get("/me", requireAuth, authController.me);

module.exports = router;
