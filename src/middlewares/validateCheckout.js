// VALIDAÇÃO DO CHECKOUT
// O que é: middleware que confere os dados do formulário de compra ANTES de chegar
// ao controller. Usa o Zod, que descreve o formato esperado (um "molde").
// Ideia de segurança: só aceitamos o que o cliente PODE informar (produto e CPF).
// Nome e e-mail NÃO vêm do formulário: vêm da conta logada (sessão), como em um e-commerce comum. O preço NUNCA é aceito do navegador: vem do catálogo do servidor.
// Quem usa: src/routes/paymentRoutes.js.
const { z } = require("zod");
const AppError = require("../utils/AppError");
const { isValidCpf } = require("../utils/cpf");

// Cria a regra "isto precisa ser um texto", com mensagens em português.
// "label" é o nome do campo para a mensagem de erro.
const text = (label) =>
  z.string({
    required_error: `${label} é obrigatório.`,
    invalid_type_error: `${label} deve ser um texto.`,
  });

// Só o que o cliente PODE informar. Preço e nome do produto vêm do servidor.
// Cada campo é limpo (trim tira espaços) e conferido.
const checkoutSchema = z.object({
  productId: text("Produto").trim().min(1, "Produto é obrigatório.").max(50),
  // CPF: primeiro tira tudo que não é número (a máscara some) e depois confere
  // os dígitos verificadores. No banco o CPF fica só com números.
  customerDocument: text("CPF")
    .transform((value) => value.replace(/\D/g, ""))
    .refine(isValidCpf, "CPF inválido."),
});

// O middleware em si. Se os dados são inválidos, lança erro 400 com a lista de
// problemas por campo (o front mostra cada mensagem embaixo do campo certo).
function validateCheckoutInput(req, res, next) {
  // safeParse não lança erro: devolve { success, data } ou { success, error }.
  const result = checkoutSchema.safeParse(req.body ?? {});

  if (!result.success) {
    // Converte os problemas do Zod em uma lista simples: campo + mensagem.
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
  // (por exemplo, um "amountCents: 1" inventado nunca chega ao service).
  req.validatedBody = result.data;
  next();
}

module.exports = { validateCheckoutInput };
