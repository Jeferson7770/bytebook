// SENHAS: HASH E VERIFICAÇÃO (scrypt)
// O que é: funções para guardar e conferir senhas com segurança. A senha NUNCA é
// guardada: guardamos só um "hash" (uma impressão digital que não dá para
// reverter). Usa o scrypt, que já vem no Node (nenhuma biblioteca extra).
// Quem usa: src/services/authService.js (cadastro e login) e os testes.
const crypto = require("crypto");
const { promisify } = require("util");

// Transforma o scrypt (que usa callback) em uma função que podemos usar com await.
const scrypt = promisify(crypto.scrypt);

// scrypt (nativo do Node, sem dependências): senha lenta de propósito e com sal único.
// Formato guardado: scrypt$N$r$p$salt(base64)$hash(base64)
// Parâmetros de custo: quanto maiores, mais memória e tempo gastam (e mais difícil
// para quem roubar o banco testar palpites). Eles ficam gravados junto do hash,
// então dá para aumentar a força no futuro sem quebrar contas antigas.
const N = 16384;
const R = 8;
const P = 1;
// Tamanho do hash em bytes.
const KEY_LENGTH = 64;

// Gera o hash de uma senha. Devolve o texto no formato acima para guardar no banco.
async function hashPassword(password) {
  // Sal: 16 bytes aleatórios, diferentes para cada usuário. Duas pessoas com a
  // mesma senha acabam com hashes diferentes.
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${derived.toString("base64")}`;
}

// Confere se uma senha digitada bate com o hash guardado. Devolve true ou false.
// Nunca lança erro com hash vazio ou malformado: apenas devolve false.
async function verifyPassword(password, stored) {
  // O hash guardado tem 6 partes separadas por "$". Se não tem, é inválido.
  const parts = String(stored || "").split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;

  // Recupera os parâmetros, o sal e o hash esperado a partir do texto guardado.
  const [, n, r, p, saltB64, hashB64] = parts;
  const expected = Buffer.from(hashB64, "base64");
  // Refaz o hash da senha digitada com o MESMO sal e parâmetros.
  const derived = await scrypt(
    password,
    Buffer.from(saltB64, "base64"),
    expected.length,
    { N: Number(n), r: Number(r), p: Number(p) },
  );
  // Comparação em tempo constante (evita descobrir a senha pelo tempo de resposta)
  // Um "===" comum para na primeira diferença, e o tempo que leva poderia vazar
  // pistas; timingSafeEqual leva sempre o mesmo tempo.
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

module.exports = { hashPassword, verifyPassword };
