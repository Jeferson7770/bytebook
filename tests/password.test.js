const { test } = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../src/utils/password");

test("o hash não contém a senha e usa o formato scrypt", async () => {
  const hash = await hashPassword("minha-senha-123");
  assert.ok(hash.startsWith("scrypt$"));
  assert.ok(!hash.includes("minha-senha-123"));
});

test("a mesma senha gera hashes diferentes (sal único)", async () => {
  const [a, b] = await Promise.all([hashPassword("igual"), hashPassword("igual")]);
  assert.notEqual(a, b);
});

test("verifica a senha correta e recusa a errada", async () => {
  const hash = await hashPassword("senha-correta");
  assert.equal(await verifyPassword("senha-correta", hash), true);
  assert.equal(await verifyPassword("senha-errada", hash), false);
});

test("recusa hash malformado ou vazio sem lançar erro", async () => {
  assert.equal(await verifyPassword("x", ""), false);
  assert.equal(await verifyPassword("x", undefined), false);
  assert.equal(await verifyPassword("x", "texto-qualquer"), false);
  assert.equal(await verifyPassword("x", "bcrypt$1$2$3$4$5"), false);
});
