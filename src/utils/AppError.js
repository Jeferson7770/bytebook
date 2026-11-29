// ERRO "ESPERADO" DA APLICAÇÃO
// O que é: um erro que nós mesmos lançamos de propósito (ex.: "produto não
// encontrado", "e-mail já cadastrado"). Além da mensagem, carrega:
//   - status:  número HTTP da resposta (404, 400, 401, 409, 502...)
//   - code:    um código curto para o front-end reconhecer (ex.: "NOT_FOUND")
//   - details: lista opcional com erros por campo (usada na validação)
// Quem usa: services e middlewares lançam (throw new AppError(...));
// o errorHandler captura e transforma em resposta JSON padronizada.
// A mensagem é segura para mostrar ao usuário (nunca contém segredos).
class AppError extends Error {
  constructor(message, status = 500, code = "INTERNAL_ERROR", details = null) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

module.exports = AppError;
