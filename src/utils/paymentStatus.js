const STATUSES = ["PENDING", "PAID", "FAILED", "EXPIRED", "CANCELED"];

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

function normalizeStatus(gatewayStatus) {
  const key = String(gatewayStatus ?? "").trim().toUpperCase();
  return GATEWAY_STATUS_MAP[key] || "PENDING";
}

module.exports = { STATUSES, normalizeStatus };
