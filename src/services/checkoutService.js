const crypto = require("crypto");
const env = require("../config/env");
const { getProduct } = require("../config/products");
const transactionRepository = require("../repositories/transactionRepository");
const juntosefazGateway = require("../gateways/juntosefazGateway");
const AppError = require("../utils/AppError");
const { describeError } = require("../utils/safeError");

// No modo mock local, o Pix "é pago" depois deste tempo (demonstra a mudança de status)
const MOCK_PAYMENT_DELAY_MS = 15000;

// O gateway limita 120 req/min por IP. A tela consulta a cada 5s, então
// consultamos o gateway no máximo 1x a cada 15s por pagamento.
const GATEWAY_CHECK_INTERVAL_MS = 15000;
const lastGatewayCheck = new Map();

const REFERENCE_PATTERN = /^REF-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isSandboxToolsEnabled = () => env.nodeEnv !== "production";

// Só expõe ao navegador o necessário. Nada de e-mail, CPF ou nome do cliente.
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

async function processCheckout(input) {
  // Preço e nome vêm do catálogo do servidor, nunca do cliente
  const product = getProduct(input.productId);
  if (!product) {
    throw new AppError("Produto não encontrado.", 404, "PRODUCT_NOT_FOUND");
  }

  // UUID aleatório: não dá para adivinhar/enumerar referências de outros clientes
  const reference = `REF-${crypto.randomUUID()}`;

  // 1. Registra a intenção de pagamento ANTES de falar com o gateway
  await transactionRepository.createTransaction({
    reference,
    productName: product.name,
    amountCents: product.priceCents,
    customerName: input.customerName,
    customerEmail: input.customerEmail,
    customerDocument: input.customerDocument,
    paymentMethod: "pix",
    gateway: "juntosefaz",
  });

  // 2. Gera o pagamento no gateway
  let gatewayResult;
  try {
    gatewayResult = await juntosefazGateway.createPixPayment({
      reference,
      amountCents: product.priceCents,
      description: product.name,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
    });
  } catch (error) {
    console.error("Falha ao criar pagamento no gateway:", describeError(error));
    await transactionRepository.updateStatusByReference(reference, "FAILED");
    throw new AppError(
      "Não foi possível gerar o pagamento agora. Tente novamente.",
      502,
      "GATEWAY_ERROR",
    );
  }

  // 3. Salva o retorno do gateway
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
  if (tx.status !== "PENDING") {
    lastGatewayCheck.delete(tx.reference);
    return tx;
  }

  try {
    let newStatus = null;

    if (env.gateway.sandboxMock) {
      const ageMs = Date.now() - new Date(tx.created_at).getTime();
      if (ageMs > MOCK_PAYMENT_DELAY_MS) newStatus = "PAID";
    } else if (tx.gateway_transaction_id) {
      const lastCheck = lastGatewayCheck.get(tx.reference) || 0;
      if (Date.now() - lastCheck >= GATEWAY_CHECK_INTERVAL_MS) {
        lastGatewayCheck.set(tx.reference, Date.now());
        newStatus = await juntosefazGateway.getPaymentStatus(
          tx.gateway_transaction_id,
        );
      }
    }

    if (newStatus && newStatus !== "PENDING") {
      const updated = await transactionRepository.updateStatusByReference(
        tx.reference,
        newStatus,
      );
      lastGatewayCheck.delete(tx.reference);
      return updated || tx;
    }
  } catch (error) {
    console.error("Falha ao consultar status no gateway:", describeError(error));
  }

  return tx;
}

async function getTransactionStatus(reference) {
  const transaction = await findOrFail(reference);
  return toPublicTransaction(await refreshPendingStatus(transaction));
}

// Só fora de produção. O staging do gateway não altera status sozinho (não persiste
// nada), então esta ação chama POST /payments/:id/approve para demonstrar o fluxo.
async function simulateApproval(reference) {
  if (!isSandboxToolsEnabled()) {
    throw new AppError("Rota não encontrada.", 404, "NOT_FOUND");
  }

  const transaction = await findOrFail(reference);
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

module.exports = {
  processCheckout,
  getTransactionStatus,
  simulateApproval,
  isSandboxToolsEnabled,
};
