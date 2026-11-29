const axios = require("axios");
const env = require("../config/env");
const { normalizeStatus } = require("../utils/paymentStatus");

const RESOURCE = "/payments";

const http = axios.create({
  baseURL: env.gateway.baseUrl,
  timeout: 10000,
});

function authHeaders() {
  return {
    Authorization: `Bearer ${env.gateway.apiKey}`,
    "Content-Type": "application/json",
  };
}

async function createPixPayment(transactionData) {
  if (env.gateway.sandboxMock) {
    return {
      gatewayTransactionId: `MOCK_TX_${transactionData.reference}`,
      pixCode: `SIMULATED_PIX_NOT_PAYABLE_${transactionData.reference}`,
      status: "PENDING",
    };
  }

  const response = await http.post(
    RESOURCE,
    {
      amount: transactionData.amountCents / 100,
      currency: "BRL",
      method: "pix",
      reference: transactionData.reference,
      description: transactionData.description,
      name: transactionData.customerName,
      email: transactionData.customerEmail,
    },
    { headers: authHeaders() },
  );

  const id = response.data?.id;
  const pixCode = response.data?.pix_code;

  if (!id || !pixCode) {
    throw new Error("Resposta do gateway sem id ou pix_code.");
  }

  return {
    gatewayTransactionId: String(id),
    pixCode,
    status: normalizeStatus(response.data.status),
  };
}

async function getPaymentStatus(gatewayTransactionId) {
  const response = await http.get(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}`,
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

async function approvePayment(gatewayTransactionId) {
  const response = await http.post(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}/approve`,
    { reason: "simulacao-sandbox" },
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

module.exports = { createPixPayment, getPaymentStatus, approvePayment };
