// =====================================================================
// ARQUIVO: src/services/checkoutService.js
// O QUE É: o "cérebro" das compras (camada de serviço = regras de negócio).
// O QUE FAZ: cria o pagamento, consulta/atualiza o status, simula a
//            aprovação (só em teste) e lista o histórico do usuário.
// QUEM USA: src/controllers/paymentController.js.
// ANALOGIA: o gerente: o controller (atendente) recebe o pedido, o gerente
//           decide o que fazer, o repository (arquivista) guarda no banco e
//           o gateway (telefonista) fala com o serviço externo.
// =====================================================================

// crypto: ferramenta nativa do Node (aqui, para gerar UUID aleatório).
const crypto = require("crypto");
const env = require("../config/env");
// Catálogo de produtos (o preço mora no servidor!).
const { getProduct } = require("../config/products");
// Repository: único lugar que faz SQL das transações.
const transactionRepository = require("../repositories/transactionRepository");
// Gateway: único lugar que fala com o Juntos Se Faz.
const juntosefazGateway = require("../gateways/juntosefazGateway");
const AppError = require("../utils/AppError");
// Resume erros para o log sem vazar segredos (como o token).
const { describeError } = require("../utils/safeError");

// No modo mock local, o Pix "é pago" depois deste tempo (demonstra a mudança de status)
const MOCK_PAYMENT_DELAY_MS = 15000;

// O gateway limita 120 req/min por IP. A tela consulta a cada 5s, então
// consultamos o gateway no máximo 1x a cada 15s por pagamento.
const GATEWAY_CHECK_INTERVAL_MS = 15000;
// Map = "caderninho" na memória: referência -> hora da última consulta ao gateway.
const lastGatewayCheck = new Map();

// Formato válido de referência: "REF-" + UUID (ex.: REF-1b9d...). Qualquer outra coisa é recusada.
const REFERENCE_PATTERN = /^REF-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// A simulação de aprovação só existe fora de produção (segurança: ninguém aprova sem pagar).
const isSandboxToolsEnabled = () => env.nodeEnv !== "production";

// Só expõe ao navegador o necessário. Nada de e-mail, CPF ou nome do cliente.
// ENTRADA: linha do banco (nomes_com_underscore). SAÍDA: objeto público (camelCase).
function toPublicTransaction(tx) {
  return {
    reference: tx.reference,
    productName: tx.product_name,
    amountCents: tx.amount_cents,
    status: tx.status,
    pixCode: tx.pix_code,
    createdAt: tx.created_at,
    updatedAt: tx.updated_at,
  };
}

// Procura a transação pela referência ou lança erro 404.
async function findOrFail(reference) {
  // Mesma resposta para formato inválido e inexistente (não revela nada)
  if (!REFERENCE_PATTERN.test(reference)) {
    throw new AppError("Transação não encontrada.", 404, "NOT_FOUND");
  }
  const transaction = await transactionRepository.findByReference(reference);
  if (!transaction) {
    throw new AppError("Transação não encontrada.", 404, "NOT_FOUND");
  }
  return transaction;
}

// FLUXO PRINCIPAL: cria uma compra.
// ENTRADA: dados já validados (produto e CPF) + o usuário LOGADO (id, nome, e-mail).
// Como em um e-commerce comum, nome e e-mail vêm da conta, não de um formulário.
// SAÍDA: dados públicos da transação (com o código Pix).
async function processCheckout(input, user) {
  // Preço e nome vêm do catálogo do servidor, nunca do cliente
  const product = getProduct(input.productId);
  if (!product) {
    throw new AppError("Produto não encontrado.", 404, "PRODUCT_NOT_FOUND");
  }

  // UUID aleatório: não dá para adivinhar/enumerar referências de outros clientes
  const reference = `REF-${crypto.randomUUID()}`;

  // 1. Registra a intenção de pagamento ANTES de falar com o gateway
  // (se algo der errado depois, existe registro do que foi tentado)
  await transactionRepository.createTransaction({
    reference,
    productName: product.name,
    amountCents: product.priceCents,
    customerName: user.name,
    customerEmail: user.email,
    customerDocument: input.customerDocument,
    paymentMethod: "pix",
    gateway: "juntosefaz",
    userId: user.id, // vem da sessão (cookie), nunca do corpo da requisição
  });

  // 2. Gera o pagamento no gateway
  let gatewayResult;
  try {
    gatewayResult = await juntosefazGateway.createPixPayment({
      reference,
      amountCents: product.priceCents,
      description: product.name,
      customerName: user.name,
      customerEmail: user.email,
    });
  } catch (error) {
    // Falhou: loga um resumo seguro, marca como FAILED e responde 502 amigável.
    console.error("Falha ao criar pagamento no gateway:", describeError(error));
    await transactionRepository.updateStatusByReference(reference, "FAILED");
    throw new AppError(
      "Não foi possível gerar o pagamento agora. Tente novamente.",
      502,
      "GATEWAY_ERROR",
    );
  }

  // 3. Salva o retorno do gateway (id da cobrança, código Pix e status)
  const updated = await transactionRepository.updateGatewayData(reference, {
    gatewayTransactionId: gatewayResult.gatewayTransactionId,
    pixCode: gatewayResult.pixCode,
    status: gatewayResult.status,
  });

  return toPublicTransaction(updated);
}

// Atualiza transações pendentes consultando o gateway (ou simulando, no modo mock).
// Se a consulta falhar, devolve o status salvo em vez de quebrar a tela.
async function refreshPendingStatus(tx) {
  // Status final (pago, falhou...) nunca muda: devolve como está.
  if (tx.status !== "PENDING") {
    lastGatewayCheck.delete(tx.reference);
    return tx;
  }

  try {
    let newStatus = null;

    if (env.gateway.sandboxMock) {
      // Mock: depois de 15 s desde a criação, considera pago.
      const ageMs = Date.now() - new Date(tx.created_at).getTime();
      if (ageMs > MOCK_PAYMENT_DELAY_MS) newStatus = "PAID";
    } else if (tx.gateway_transaction_id) {
      // Real: só pergunta ao gateway se já passaram 15 s desde a última pergunta.
      const lastCheck = lastGatewayCheck.get(tx.reference) || 0;
      if (Date.now() - lastCheck >= GATEWAY_CHECK_INTERVAL_MS) {
        lastGatewayCheck.set(tx.reference, Date.now());
        newStatus = await juntosefazGateway.getPaymentStatus(
          tx.gateway_transaction_id,
        );
      }
    }

    // Só grava se houve mudança de verdade.
    if (newStatus && newStatus !== "PENDING") {
      const updated = await transactionRepository.updateStatusByReference(
        tx.reference,
        newStatus,
      );
      lastGatewayCheck.delete(tx.reference);
      return updated || tx;
    }
  } catch (error) {
    // Erro na consulta não derruba a tela: loga e devolve o que já temos.
    console.error("Falha ao consultar status no gateway:", describeError(error));
  }

  return tx;
}

// Consulta de status usada pela tela (a cada 5 s) e pelo botão "Verificar status".
async function getTransactionStatus(reference) {
  const transaction = await findOrFail(reference);
  return toPublicTransaction(await refreshPendingStatus(transaction));
}

// Só fora de produção. O staging do gateway não altera status sozinho (não persiste
// nada), então esta ação chama POST /payments/:id/approve para demonstrar o fluxo.
async function simulateApproval(reference) {
  // Em produção, finge que a rota nem existe (404).
  if (!isSandboxToolsEnabled()) {
    throw new AppError("Rota não encontrada.", 404, "NOT_FOUND");
  }

  const transaction = await findOrFail(reference);
  // Se já tem status final, não faz nada.
  if (transaction.status !== "PENDING") {
    return toPublicTransaction(transaction);
  }

  let newStatus;
  if (env.gateway.sandboxMock) {
    newStatus = "PAID";
  } else {
    try {
      newStatus = await juntosefazGateway.approvePayment(
        transaction.gateway_transaction_id,
      );
    } catch (error) {
      console.error("Falha ao simular aprovação:", describeError(error));
      throw new AppError(
        "Não foi possível simular a aprovação agora.",
        502,
        "GATEWAY_ERROR",
      );
    }
  }

  const updated =
    newStatus !== "PENDING"
      ? await transactionRepository.updateStatusByReference(reference, newStatus)
      : null;

  return toPublicTransaction(updated || transaction);
}

// Histórico do usuário logado. O código Pix só aparece enquanto o pagamento está pendente.
// ENTRADA: id do usuário (vem da sessão). SAÍDA: lista de pedidos, do mais novo ao mais antigo.
async function listUserPayments(userId) {
  const rows = await transactionRepository.listByUser(userId);
  return rows.map((tx) => ({
    reference: tx.reference,
    productName: tx.product_name,
    amountCents: tx.amount_cents,
    status: tx.status,
    pixCode: tx.status === "PENDING" ? tx.pix_code : null,
    createdAt: tx.created_at,
  }));
}

module.exports = {
  processCheckout,
  listUserPayments,
  getTransactionStatus,
  simulateApproval,
  isSandboxToolsEnabled,
};
