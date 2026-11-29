// =====================================================================
// ARQUIVO: src/gateways/juntosefazGateway.js
// O QUE É: o "telefonista" que fala com o gateway Juntos Se Faz.
// O QUE FAZ: tem 3 funções: criar o Pix, consultar o status e aprovar
//            (simulação de teste). É o ÚNICO arquivo que faz chamadas HTTP
//            para o gateway; o resto do sistema só chama estas funções.
// QUEM USA: src/services/checkoutService.js.
// POR QUE ISOLAR: se o gateway mudar, só este arquivo precisa mudar.
// =====================================================================

// Axios: biblioteca que faz requisições HTTP (como o "fetch" do navegador).
const axios = require("axios");
const env = require("../config/env");
// Traduz status do gateway ("approved") para os nossos ("PAID").
const { normalizeStatus } = require("../utils/paymentStatus");

// Recurso da API do gateway usado para pagamentos (documentação v1: /payments).
const RESOURCE = "/payments";

// Timeout evita que a requisição do usuário fique pendurada se o gateway travar
// baseURL: endereço base; assim só escrevemos "/payments" nas chamadas.
const http = axios.create({
  baseURL: env.gateway.baseUrl,
  timeout: 10000, // 10 segundos
});

// Monta os cabeçalhos exigidos pelo gateway.
// "Bearer <token>" = a "senha" da API; fica só no servidor, nunca no navegador.
function authHeaders() {
  return {
    Authorization: `Bearer ${env.gateway.apiKey}`,
    "Content-Type": "application/json",
  };
}

// Cria o pagamento Pix.
// Documentação: POST /payments  { amount (em REAIS, ex.: 39.9), currency, method, reference, ... }
// Resposta: { id, status, pix_code, ... }. Campos desconhecidos são ignorados pelo gateway.
// ENTRADA: dados da compra (referência, valor em centavos, descrição, nome, e-mail).
// SAÍDA: { gatewayTransactionId, pixCode, status } já no formato interno.
async function createPixPayment(transactionData) {
  // Modo simulação local: não chama o gateway (útil para demo e testes)
  if (env.gateway.sandboxMock) {
    return {
      gatewayTransactionId: `MOCK_TX_${transactionData.reference}`,
      pixCode: `SIMULATED_PIX_NOT_PAYABLE_${transactionData.reference}`,
      status: "PENDING",
    };
  }

  // Chamada real: POST para o gateway com os dados do pagamento.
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

  // Pega do retorno o id da cobrança e o código "copia e cola" do Pix.
  const id = response.data?.id;
  const pixCode = response.data?.pix_code;

  // Resposta incompleta = não confiamos: melhor falhar do que salvar lixo.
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
// ENTRADA: id do pagamento no gateway. SAÍDA: status interno (PENDING, PAID...).
async function getPaymentStatus(gatewayTransactionId) {
  // encodeURIComponent protege o id para ele não "quebrar" a URL.
  const response = await http.get(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}`,
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

// Simula a aprovação no sandbox: POST /payments/:id/approve
// Como o staging não muda o status sozinho, é a forma de demonstrar um pagamento aprovado.
// (O checkoutService só chama isto fora de produção.)
async function approvePayment(gatewayTransactionId) {
  const response = await http.post(
    `${RESOURCE}/${encodeURIComponent(gatewayTransactionId)}/approve`,
    { reason: "simulacao-sandbox" },
    { headers: authHeaders() },
  );
  return normalizeStatus(response.data?.status);
}

module.exports = { createPixPayment, getPaymentStatus, approvePayment };
