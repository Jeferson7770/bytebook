const test = require("node:test");
const assert = require("node:assert/strict");
const { isValidCpf } = require("../src/utils/cpf");

test("aceita CPF válido, com ou sem máscara", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("52998224725"), true);
});

test("rejeita CPF com dígito verificador errado", () => {
  assert.equal(isValidCpf("529.982.247-24"), false);
});

test("rejeita sequências repetidas", () => {
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCpf("00000000000"), false);
});

test("rejeita tamanho incorreto e valores vazios", () => {
  assert.equal(isValidCpf("123"), false);
  assert.equal(isValidCpf(""), false);
  assert.equal(isValidCpf(undefined), false);
  assert.equal(isValidCpf(null), false);
});
