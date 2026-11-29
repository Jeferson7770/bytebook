const { pool } = require("../config/db");

async function createTransaction(data) {
  const query = `
    INSERT INTO transactions (
      reference, product_name, amount_cents, customer_name,
      customer_email, customer_document, payment_method, gateway, user_id, status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
    RETURNING *;
  `;

  const values = [
    data.reference,
    data.productName,
    data.amountCents,
    data.customerName,
    data.customerEmail,
    data.customerDocument,
    data.paymentMethod,
    data.gateway || "juntosefaz",
    data.userId || null,
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

async function updateGatewayData(
  reference,
  { gatewayTransactionId, pixCode, status },
) {
  const query = `
    UPDATE transactions
    SET gateway_transaction_id = $1,
        pix_code = $2,
        status = $3,
        updated_at = NOW()
    WHERE reference = $4
    RETURNING *;
  `;
  const result = await pool.query(query, [
    gatewayTransactionId,
    pixCode,
    status,
    reference,
  ]);
  return result.rows[0];
}

async function findByReference(reference) {
  const result = await pool.query(
    "SELECT * FROM transactions WHERE reference = $1;",
    [reference],
  );
  return result.rows[0];
}

async function listByUser(userId, limit = 50) {
  const result = await pool.query(
    `SELECT reference, product_name, amount_cents, status, pix_code, created_at
     FROM transactions
     WHERE user_id = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2;`,
    [userId, limit],
  );
  return result.rows;
}

async function updateStatusByReference(reference, status) {
  const query = `
    UPDATE transactions
    SET status = $1,
        updated_at = NOW()
    WHERE reference = $2 AND status = 'PENDING'
    RETURNING *;
  `;
  const result = await pool.query(query, [status, reference]);
  return result.rows[0];
}

module.exports = {
  createTransaction,
  updateGatewayData,
  findByReference,
  listByUser,
  updateStatusByReference,
};
