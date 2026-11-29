const crypto = require("crypto");
const env = require("../config/env");
const { getProduct } = require("../config/products");
const transactionRepository = require("../repositories/transactionRepository");
const juntosefazGateway = require("../gateways/juntosefazGateway");
const AppError = require("../utils/AppError");
const { describeError } = require("../utils/safeError");

const MOCK_PAYMENT_DELAY_MS = 15000;

const GATEWAY_CHECK_INTERVAL_MS = 15000;
const lastGatewayCheck = new Map();

const REFERENCE_PATTERN = /^REF-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const isSandboxToolsEnabled = () =>
  env.nodeEnv !== "production" || env.sandboxTools;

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
  if (!REFERENCE_PATTERN.test(reference)) {
    throw new AppError("Transação não encontrada.", 404, "NOT_FOUND");
  }
  const transaction = await transactionRepository.findByReference(reference);
  if (!transaction) {
    throw new AppError("Transação não encontrada.", 404, "NOT_FOUND");
  }
  return transaction;
}

async function processCheckout(input, user) {
  const product = getProduct(input.productId);
  if (!product) {
    throw new AppError("Produto não encontrado.", 404, "PRODUCT_NOT_FOUND");
  }

  const reference = `REF-${crypto.randomUUID()}`;

  await transactionRepository.createTransaction({
    reference,
    productName: product.name,
    amountCents: product.priceCents,
    customerName: user.name,
    customerEmail: user.email,
    customerDocument: input.customerDocument,
    paymentMethod: "pix",
    gateway: "juntosefaz",
    userId: user.id,
  });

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
    console.error("Falha ao criar pagamento no gateway:", describeError(error));
    await transactionRepository.updateStatusByReference(reference, "FAILED");
    throw new AppError(
      "Não foi possível gerar o pagamento agora. Tente novamente.",
      502,
      "GATEWAY_ERROR",
    );
  }

  const updated = await transactionRepository.updateGatewayData(reference, {
    gatewayTransactionId: gatewayResult.gatewayTransactionId,
    pixCode: gatewayResult.pixCode,
    status: gatewayResult.status,
  });

  return toPublicTransaction(updated);
}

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
