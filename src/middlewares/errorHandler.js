const AppError = require("../utils/AppError");
const { describeError } = require("../utils/safeError");

function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "Rota não encontrada." },
  });
}

// Middleware central de erros (Express 5 encaminha erros de handlers async para cá)
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  // JSON malformado enviado pelo cliente
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_JSON", message: "JSON inválido na requisição." },
    });
  }

  // Corpo grande demais
  if (err.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      error: { code: "PAYLOAD_TOO_LARGE", message: "Requisição muito grande." },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
  }

  // Erro inesperado: loga o resumo e devolve mensagem genérica (sem stack/segredos)
  console.error("Erro inesperado:", describeError(err));
  return res.status(500).json({
    success: false,
    error: {
      code: "INTERNAL_ERROR",
      message: "Erro interno. Tente novamente em instantes.",
    },
  });
}

module.exports = { notFoundHandler, errorHandler };
