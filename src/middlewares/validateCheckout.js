const { z } = require("zod");
const AppError = require("../utils/AppError");
const { isValidCpf } = require("../utils/cpf");

const text = (label) =>
  z.string({
    required_error: `${label} é obrigatório.`,
    invalid_type_error: `${label} deve ser um texto.`,
  });

// Só o que o cliente PODE informar. Preço e nome do produto vêm do servidor.
const checkoutSchema = z.object({
  productId: text("Produto").trim().min(1, "Produto é obrigatório.").max(50),
  customerName: text("Nome")
    .trim()
    .min(3, "Informe o nome completo.")
    .max(120, "Nome muito longo (máx. 120 caracteres)."),
  customerEmail: text("E-mail")
    .trim()
    .toLowerCase()
    .max(160, "E-mail muito longo (máx. 160 caracteres).")
    .email("E-mail inválido."),
  customerDocument: text("CPF")
    .transform((value) => value.replace(/\D/g, ""))
    .refine(isValidCpf, "CPF inválido."),
});

function validateCheckoutInput(req, res, next) {
  const result = checkoutSchema.safeParse(req.body ?? {});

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

  // Campos extras enviados pelo cliente são descartados pelo Zod
  req.validatedBody = result.data;
  next();
}

module.exports = { validateCheckoutInput };
