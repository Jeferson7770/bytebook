// =====================================================================
// ARQUIVO: src/config/db.js
// O QUE É: a conexão com o banco PostgreSQL e a criação das tabelas.
// O QUE FAZ: cria um "pool" (grupo de conexões reaproveitáveis) e, ao
//            iniciar o servidor, cria as tabelas users, sessions e
//            transactions se ainda não existirem.
// QUEM USA: os repositories (consultas SQL), o /health e o app.js.
// ANALOGIA: o pool é um "estacionamento de conexões": em vez de abrir uma
//           conexão nova a cada visita (lento), pega-se uma livre e devolve-se.
// =====================================================================

// Pool: classe do driver "pg" que gerencia as conexões.
const { Pool } = require("pg");
const env = require("./env");

// Cria o pool usando o endereço do banco (DATABASE_URL) vindo do .env.
const pool = new Pool({
  connectionString: env.databaseUrl,
});

// Evita que um erro em conexão ociosa derrube o processo sem log
// (sem este "ouvinte", um erro solto poderia fechar o servidor).
pool.on("error", (err) => {
  console.error("Erro inesperado no pool do PostgreSQL:", err.message);
});

// Cria (ou atualiza) as tabelas. Roda toda vez que o servidor sobe.
// "IF NOT EXISTS" = só cria se ainda não existir, então é seguro repetir.
async function initDatabase() {
  // Usuários (senha guardada só como hash scrypt, nunca em texto)
  // email UNIQUE: o próprio banco impede dois cadastros com o mesmo e-mail.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      email VARCHAR(160) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);

  // Sessões no servidor: guardamos só o hash do token que vai no cookie
  // ON DELETE CASCADE: se o usuário for apagado, suas sessões somem junto.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash CHAR(64) PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
      created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
    );
  `);

  // Pedidos/pagamentos.
  // - user_id: dono da compra (comprar exige conta; fica NULL só se a conta for apagada).
  // - ON DELETE SET NULL: se o usuário for apagado, o pedido continua (registro financeiro).
  // - amount_cents em centavos (inteiro) evita erro de arredondamento; CHECK > 0 impede valor inválido.
  // - status só aceita os 5 valores válidos (defesa extra além do código).
  await pool.query(`
    CREATE TABLE IF NOT EXISTS transactions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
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

  // Bancos criados antes do login: acrescenta a coluna sem perder dados
  // (migração simples: se a tabela é antiga e não tem user_id, ele é adicionado).
  await pool.query(`
    ALTER TABLE transactions
    ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;
  `);
  // Índice = "índice remissivo" do banco: deixa a busca do histórico por usuário rápida.
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_transactions_user_created
    ON transactions (user_id, created_at DESC);
  `);
  // Índice para achar rápido as sessões vencidas na limpeza.
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions (expires_at);
  `);
}

// Fecha todas as conexões (usado ao desligar o servidor).
async function closePool() {
  await pool.end();
}

module.exports = { pool, initDatabase, closePool };
