// Status internos da aplicação (iguais ao CHECK da tabela).
const STATUSES = ["PENDING", "PAID", "FAILED", "EXPIRED", "CANCELED"];

// Traduz o status que o gateway devolve para um dos status internos.
// Valores do gateway (documentação v1): pending, approved, declined, failed,
// e, nas ações: cancelled, expired, captured, confirmed, refunded.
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
function normalizeStatus(gatewayStatus) {
  const key = String(gatewayStatus ?? "").trim().toUpperCase();
  return GATEWAY_STATUS_MAP[key] || "PENDING";
}

module.exports = { STATUSES, normalizeStatus };
