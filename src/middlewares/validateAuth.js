// VALIDAÇÃO DE CADASTRO E LOGIN
// O que é: middlewares que conferem os dados enviados em /api/auth/register e
// /api/auth/login ANTES de chegarem ao controller.
// Como funciona: usa o Zod, que descreve o formato esperado (um "molde"). Se os
// dados não encaixam no molde, lançamos um erro 400 com a lista de problemas por
// campo; se encaixam, guardamos os dados limpos em req.validatedBody.
// Quem usa: src/routes/authRoutes.js.
const { z } = require("zod");
const AppError = require("../utils/AppError");

// Cria a regra "isto precisa ser um texto", com mensagens em português.
// "label" é o nome do campo para a mensagem (ex.: "Nome é obrigatório.").
const text = (label) =>
  z.string({
    required_error: `${label} é obrigatório.`,
    invalid_type_error: `${label} deve ser um texto.`,
  });

// Regra do e-mail (usada no cadastro e no login):
// tira espaços, passa para minúsculas (assim "Ana@x.com" e "ana@x.com" são o
// mesmo e-mail), limita o tamanho e confere o formato.
const email = text("E-mail")
  .trim()
  .toLowerCase()
  .max(160, "E-mail muito longo (máx. 160 caracteres).")
  .email("E-mail inválido.");

// Molde do cadastro: nome, e-mail e senha.
const registerSchema = z.object({
  name: text("Nome")
    .trim()
    .min(3, "Informe o nome completo.")
    .max(120, "Nome muito longo (máx. 120 caracteres)."),
  email,
  // Máximo evita enviar senhas gigantes só para gastar processamento do servidor
  // (o hash scrypt é lento de propósito, então uma senha enorme custaria caro).
  password: text("Senha")
    .min(8, "A senha deve ter pelo menos 8 caracteres.")
    .max(128, "A senha deve ter no máximo 128 caracteres."),
});

// Molde do login: aqui não exigimos 8 caracteres (só "não vazia"), para não
// revelar a regra de senha a quem está apenas tentando adivinhar.
const loginSchema = z.object({
  email,
  password: text("Senha").min(1, "Informe a senha.").max(128),
});

// Fábrica de middleware: recebe um molde (schema) e devolve a função middleware
// que valida a requisição com ele. Assim evitamos repetir o mesmo código duas vezes.
function makeValidator(schema) {
  return (req, res, next) => {
    // safeParse não lança erro: devolve { success, data } ou { success, error }.
    // "req.body ?? {}" cobre o caso de a requisição vir sem corpo.
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      // Converte os problemas do Zod em uma lista simples: qual campo e qual mensagem.
      const details = result.error.issues.map((issue) => ({
        field: issue.path[0] || "body",
        message: issue.message,
      }));
      throw new AppError(
        "Dados inválidos. Corrija os campos e tente novamente.",
        400,
        "VALIDATION_ERROR",
        details,
      );
    }
    // Dados já limpos (e-mail em minúsculas, campos extras descartados).
    req.validatedBody = result.data;
    // Passa para o próximo passo (o controller).
    next();
  };
}

module.exports = {
  validateRegister: makeValidator(registerSchema),
  validateLogin: makeValidator(loginSchema),
};
