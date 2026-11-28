const axios = require("axios");
const env = require("../config/env");
const { normalizeStatus } = require("../utils/paymentStatus");

// Recurso da API do gateway usado para pagamentos (documentação v1: /payments).
const RESOURCE = "/payments";

// Timeout evita que a requisição do usuário fique pendurada se o gateway travar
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

// Cria o pagamento Pix.
// Documentação: POST /payments  { amount (em REAIS, ex.: 39.9), currency, method, reference, ... }
// Resposta: { id, status, pix_code, ... }. Campos desconhecidos são ignorados pelo gateway.
async function createPixPayment(transactionData) {
  // Modo simulação local: não chama o gateway (útil para demo e testes)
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
      // O gateway espera o valor em reais (decimal); internamente guardamos centavos
      amount: transactionData.amountCents / 100,
      currency: "BRL",
      method: "pix",
      reference: transactionData.reference,
      description: transactionData.description,
      // Só enviamos o necessário: o gateway não usa CPF, então ele não sai da nossa base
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

// Consulta o pagamento: GET /payments/:id
// Atenção: no staging o gateway não persiste nada e responde "pending" para qualquer ID.
async function getPaymentStatus(gatewayTransactionId) {
  const response = await http.get(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}`,
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

// Simula a aprovação no sandbox: POST /payments/:id/approve
// Como o staging não muda o status sozinho, é a forma de demonstrar um pagamento aprovado.
async function approvePayment(gatewayTransactionId) {
  const response = await http.post(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}/approve`,
    { reason: "simulacao-sandbox" },
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

module.exports = { createPixPayment, getPaymentStatus, approvePayment };
