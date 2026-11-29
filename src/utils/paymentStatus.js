// TRADUÇÃO DE STATUS DO GATEWAY PARA OS STATUS DA APLICAÇÃO
// O que é: o gateway usa palavras próprias para o estado do pagamento (approved,
// declined...). A aplicação trabalha com só 5 status internos. Este arquivo faz a
// "tradução" entre os dois.
// Quem usa: o adapter do gateway (juntosefazGateway.js) e os testes.

// Status internos da aplicação (iguais ao CHECK da tabela).
// PENDING = aguardando, PAID = pago, FAILED = falhou, EXPIRED = venceu, CANCELED = cancelado.
const STATUSES = ["PENDING", "PAID", "FAILED", "EXPIRED", "CANCELED"];

// Traduz o status que o gateway devolve para um dos status internos.
// Valores do gateway (documentação v1): pending, approved, declined, failed,
// e, nas ações: cancelled, expired, captured, confirmed, refunded.
// As chaves estão em MAIÚSCULAS porque comparamos sem diferenciar maiúscula/minúscula.
const GATEWAY_STATUS_MAP = {
  PENDING: "PENDING",
  WAITING: "PENDING",
  CREATED: "PENDING",
  APPROVED: "PAID",
  CONFIRMED: "PAID",
  CAPTURED: "PAID",
  PAID: "PAID",
  DECLINED: "FAILED",
  FAILED: "FAILED",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELED",
  CANCELED: "CANCELED",
};

// Status desconhecidos (ex.: "updated", "refunded") não alteram o pedido: ficam PENDING.
// Segurança: por precaução, na dúvida nunca marcamos como pago. Só vira PAID se o
// gateway disse claramente que foi aprovado.
// Recebe o texto do gateway (pode ser nulo); devolve um dos 5 status internos.
function normalizeStatus(gatewayStatus) {
  // Limpa espaços e passa para maiúsculas; "?? ''" evita erro com null/undefined.
  const key = String(gatewayStatus ?? "").trim().toUpperCase();
  return GATEWAY_STATUS_MAP[key] || "PENDING";
}

module.exports = { STATUSES, normalizeStatus };
