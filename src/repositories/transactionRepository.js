const { pool } = require("../config/db");

// Cria a transação ANTES de chamar o gateway, sempre como PENDING
async function createTransaction(data) {
  const query = `
    INSERT INTO transactions (
      reference, product_name, amount_cents, customer_name,
      customer_email, customer_document, payment_method, gateway, status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'PENDING')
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
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

// Guarda o que o gateway devolveu (id da cobrança, código Pix e status)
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

// Busca uma transação pela referência única
async function findByReference(reference) {
  const result = await pool.query(
    "SELECT * FROM transactions WHERE reference = $1;",
    [reference],
  );
  return result.rows[0];
}

// Só altera transações ainda PENDING: um status final (PAID, FAILED...) nunca é sobrescrito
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
  updateStatusByReference,
};
