// TRATAMENTO CENTRAL DE ERROS E 404
// O que é: o "plantão de emergência" do servidor. Qualquer erro que acontecer em
// qualquer parte do sistema vem parar aqui e vira uma resposta JSON padronizada:
//   { success: false, error: { code, message, details? } }
// Assim o front-end sempre sabe como ler um erro.
// Quem usa: src/app.js (registrados por último, depois de todas as rotas).
const AppError = require("../utils/AppError");
const { describeError } = require("../utils/safeError");

// Roda quando nenhuma rota atendeu o endereço pedido (HTTP 404).
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    error: { code: "NOT_FOUND", message: "Rota não encontrada." },
  });
}

// Middleware central de erros (Express 5 encaminha erros de handlers async para cá)
// O Express reconhece um middleware de erro pelos 4 parâmetros (err, req, res, next).
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  // Se a resposta já começou a ser enviada, não dá para mudar: delega ao Express.
  if (res.headersSent) return next(err);

  // JSON malformado enviado pelo cliente
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      error: { code: "INVALID_JSON", message: "JSON inválido na requisição." },
    });
  }

  // Corpo grande demais
  // (passou do limite de 10 kb definido no app.js).
  if (err.type === "entity.too.large") {
    return res.status(413).json({
      success: false,
      error: { code: "PAYLOAD_TOO_LARGE", message: "Requisição muito grande." },
    });
  }

  // Erro "esperado": nós lançamos de propósito (AppError) com status e código
  // próprios. A mensagem é segura para o usuário. Se houver "details" (erros por
  // campo), eles vão junto.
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
  // Segurança: o usuário nunca vê detalhes internos (SQL, caminhos, token).
  // O detalhe fica só no log do servidor, já "limpo" pelo describeError.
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
