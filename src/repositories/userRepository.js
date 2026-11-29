// REPOSITORY DE USUÁRIOS
// O que é: a camada que fala com a tabela "users" no PostgreSQL (o "arquivista").
// Regra do projeto: SQL só existe nos repositories; as regras ficam nos services.
// Segurança: todas as consultas usam parâmetros ($1, $2...), o que impede
// SQL injection (o valor nunca é colado dentro do texto do SQL).
// Quem usa: src/services/authService.js.
const { pool } = require("../config/db");

// Cria um usuário. Recebe nome, e-mail e o HASH da senha (nunca a senha pura).
// Devolve o usuário criado (sem o hash: o RETURNING lista só campos públicos).
// Se o e-mail já existe, o PostgreSQL lança o erro 23505 (tratado no serviço)
async function createUser({ name, email, passwordHash }) {
  const result = await pool.query(
    `INSERT INTO users (name, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, name, email, created_at;`,
    [name, email, passwordHash],
  );
  return result.rows[0];
}

// Busca um usuário pelo e-mail (usado no login).
// Devolve a linha completa (inclui password_hash, para conferir a senha) ou
// undefined se não existir.
async function findByEmail(email) {
  const result = await pool.query("SELECT * FROM users WHERE email = $1;", [email]);
  return result.rows[0];
}

module.exports = { createUser, findByEmail };
