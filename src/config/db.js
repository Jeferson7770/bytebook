const { Pool } = require("pg");
const env = require("./env");

const pool = new Pool({
  connectionString: env.databaseUrl,
});

// Evita que um erro em conexão ociosa derrube o processo sem log
pool.on("error", (err) => {
  console.error("Erro inesperado no pool do PostgreSQL:", err.message);
});

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      reference VARCHAR(80) UNIQUE NOT NULL,
      product_name VARCHAR(120) NOT NULL,
      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
      customer_name VARCHAR(120) NOT NULL,
      customer_email VARCHAR(160) NOT NULL,
      customer_document VARCHAR(20) NOT NULL,
      payment_method VARCHAR(30) NOT NULL,
      gateway VARCHAR(40) NOT NULL DEFAULT 'juntosefaz',
      gateway_transaction_id VARCHAR(120),
      status VARCHAR(30) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PAID', 'FAILED', 'EXPIRED', 'CANCELED')),
      pix_code TEXT,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
      updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);
}

async function closePool() {
  await pool.end();
}

module.exports = { pool, initDatabase, closePool };
