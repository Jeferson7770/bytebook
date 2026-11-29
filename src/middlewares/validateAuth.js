const { z } = require("zod");
const AppError = require("../utils/AppError");

const text = (label) =>
  z.string({
    required_error: `${label} é obrigatório.`,
    invalid_type_error: `${label} deve ser um texto.`,
  });

const email = text("E-mail")
  .trim()
  .toLowerCase()
  .max(160, "E-mail muito longo (máx. 160 caracteres).")
  .email("E-mail inválido.");

const registerSchema = z.object({
  name: text("Nome")
    .trim()
    .min(3, "Informe o nome completo.")
    .max(120, "Nome muito longo (máx. 120 caracteres)."),
  email,
  password: text("Senha")
    .min(8, "A senha deve ter pelo menos 8 caracteres.")
    .max(128, "A senha deve ter no máximo 128 caracteres."),
});

const loginSchema = z.object({
  email,
  password: text("Senha").min(1, "Informe a senha.").max(128),
});

function makeValidator(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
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
    req.validatedBody = result.data;
    next();
  };
}

module.exports = {
  validateRegister: makeValidator(registerSchema),
  validateLogin: makeValidator(loginSchema),
};
