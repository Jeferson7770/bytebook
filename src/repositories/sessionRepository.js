const { pool } = require("../config/db");

async function createSession({ tokenHash, userId, expiresAt }) {
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3);",
    [tokenHash, userId, expiresAt],
  );
}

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

async function deleteSession(tokenHash) {
  await pool.query("DELETE FROM sessions WHERE token_hash = $1;", [tokenHash]);
}

async function deleteExpired() {
  await pool.query("DELETE FROM sessions WHERE expires_at <= NOW();");
}

module.exports = { createSession, findUserByTokenHash, deleteSession, deleteExpired };
