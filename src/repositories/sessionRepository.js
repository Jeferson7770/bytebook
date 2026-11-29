// REPOSITORY DE SESSÕES
// O que é: a camada que fala com a tabela "sessions" no PostgreSQL.
// O que guarda: o HASH (SHA-256) do token do cookie, o dono da sessão e a
// validade. Nunca guardamos o token puro: se o banco vazar, os hashes não servem
// como cookie.
// Segurança: consultas parametrizadas ($1, $2...), sem risco de SQL injection.
// Quem usa: src/services/authService.js.
const { pool } = require("../config/db");

// Grava uma nova sessão (chamada no login e no cadastro).
async function createSession({ tokenHash, userId, expiresAt }) {
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);",
    [tokenHash, userId, expiresAt],
  );
}

// Devolve o usuário dono da sessão, se ela ainda não expirou
// Passo a passo: procura a sessão pelo hash, junta (JOIN) com a tabela de
// usuários e só aceita se "expires_at > NOW()" (ainda dentro da validade).
// Devolve { id, name, email } ou undefined (sessão inexistente ou vencida).
async function findUserByTokenHash(tokenHash) {
  const result = await pool.query(
    `SELECT u.id, u.name, u.email
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW();`,
    [tokenHash],
  );
  return result.rows[0];
}

// Apaga uma sessão (logout): a partir daí o cookie antigo não vale mais.
async function deleteSession(tokenHash) {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1;", [tokenHash]);
}

// Limpeza de sessões vencidas
// (chamada de vez em quando pelo authService para a tabela não crescer sem parar).
async function deleteExpired() {
  await pool.query("DELETE FROM sessions WHERE expires_at <= NOW();");
}

module.exports = { createSession, findUserByTokenHash, deleteSession, deleteExpired };
