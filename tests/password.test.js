// TESTE DO HASH DE SENHA (src/utils/password.js)
// O que é: a senha é guardada como "hash" scrypt (uma impressão digital que não volta para a senha).
// Por que importa: se o banco vazar, as senhas não podem aparecer. Aqui provamos as regras do hash.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../src/utils/password");

// CENÁRIO: geramos o hash de uma senha.
// Prova que o resultado começa com "scrypt$" e que a senha original NÃO aparece dentro dele.
test("o hash não contém a senha e usa o formato scrypt", async () => {
  const hash = await hashPassword("minha-senha-123");
  assert.ok(hash.startsWith("scrypt$"));
  assert.ok(!hash.includes("minha-senha-123"));
});

// CENÁRIO: duas pessoas usam a mesma senha.
// Prova que o "sal" (tempero aleatório) faz os dois hashes serem diferentes.
test("a mesma senha gera hashes diferentes (sal único)", async () => {
  const [a, b] = await Promise.all([hashPassword("igual"), hashPassword("igual")]);
  assert.notEqual(a, b);
});

// CENÁRIO: conferimos a senha certa e uma errada contra o mesmo hash.
// Prova que a certa entra (true) e a errada é recusada (false).
test("verifica a senha correta e recusa a errada", async () => {
  const hash = await hashPassword("senha-correta");
  assert.equal(await verifyPassword("senha-correta", hash), true);
  assert.equal(await verifyPassword("senha-errada", hash), false);
});

// CENÁRIO: o "hash guardado" está vazio, indefinido, em formato estranho ou de outro algoritmo.
// Prova que a função devolve false em vez de quebrar o servidor.
test("recusa hash malformado ou vazio sem lançar erro", async () => {
  assert.equal(await verifyPassword("x", ""), false);
  assert.equal(await verifyPassword("x", undefined), false);
  assert.equal(await verifyPassword("x", "texto-qualquer"), false);
  assert.equal(await verifyPassword("x", "bcrypt$1$2$3$4$5"), false);
});
