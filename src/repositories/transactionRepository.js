// REPOSITORY DE TRANSAÇÕES
// O que é: a camada que fala com a tabela "transactions" (os pedidos/pagamentos)
// no PostgreSQL. É o "arquivista": só ele escreve SQL sobre pedidos.
// Segurança: todas as consultas usam parâmetros ($1, $2...), o que impede
// SQL injection (o valor nunca é colado dentro do texto do SQL).
// Quem usa: src/services/checkoutService.js.
const { pool } = require("../config/db");

// Cria a transação ANTES de chamar o gateway, sempre como PENDING
// Recebe os dados do pedido (referência, produto, valor em centavos, dados do
// cliente e, se houver, o id do usuário logado). Devolve a linha criada.
// Gravar antes garante que exista registro mesmo se o gateway falhar.
async function createTransaction(data) {
  const query = `
    INSERT INTO transactions (
      reference, product_name, amount_cents, customer_name,
      customer_email, customer_document, payment_method, gateway, user_id, status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
    RETURNING *;
  `;

  // A ordem deste array corresponde a $1, $2, $3... da query acima.
  const values = [
    data.reference,
    data.productName,
    data.amountCents,
    data.customerName,
    data.customerEmail,
    data.customerDocument,
    data.paymentMethod,
    data.gateway || "juntosefaz",
    // user_id é o dono da compra (null só se a conta for apagada depois).
    data.userId || null,
  ];

  const result = await pool.query(query, values);
  return result.rows[0];
}

// Guarda o que o gateway devolveu (id da cobrança, código Pix e status)
// Devolve a linha atualizada.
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
// Devolve a linha ou undefined se não existir.
async function findByReference(reference) {
  const result = await pool.query(
    "SELECT * FROM transactions WHERE reference = $1;",
    [reference],
  );
  return result.rows[0];
}

// Histórico de compras de um usuário, da mais recente para a mais antiga
// "WHERE user_id = $1" garante que cada usuário só enxerga os próprios pedidos.
// "limit" (padrão 50) evita devolver uma lista gigante. Seleciona só as colunas
// necessárias (não traz CPF nem e-mail).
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

// Só altera transações ainda PENDING: um status final (PAID, FAILED...) nunca é sobrescrito
// O "AND status = 'PENDING'" é a regra de ouro: um pagamento já pago nunca volta
// a pendente por causa de uma consulta atrasada. Se a transação já era final,
// nenhuma linha é alterada e a função devolve undefined.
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
