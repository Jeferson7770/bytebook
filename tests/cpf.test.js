// TESTE DA VALIDAÇÃO DE CPF (src/utils/cpf.js)
// O que é: testa uma função pequena e "pura" (recebe texto, devolve true/false).
// Por que importa: o CPF é validado pelos dígitos verificadores; se a regra falhar,
// aceitaríamos CPFs inventados. Cada teste: preparar (um CPF) -> agir (isValidCpf) -> conferir (assert).

const test = require("node:test");
const assert = require("node:assert/strict");
const { isValidCpf } = require("../src/utils/cpf");

// CENÁRIO: um CPF de verdade, com ou sem pontos e traço, deve ser aceito.
// Prova que a máscara (000.000.000-00) não atrapalha a validação.
test("aceita CPF válido, com ou sem máscara", () => {
  assert.equal(isValidCpf("529.982.247-25"), true);
  assert.equal(isValidCpf("52998224725"), true);
});

// CENÁRIO: mudamos só o último dígito (25 -> 24).
// Prova que os dígitos verificadores são realmente calculados, e não só o tamanho conferido.
test("rejeita CPF com dígito verificador errado", () => {
  assert.equal(isValidCpf("529.982.247-24"), false);
});

// CENÁRIO: 111.111.111-11 e 000...0 passam na conta matemática, mas não são CPFs reais.
// Prova que essas sequências repetidas são barradas.
test("rejeita sequências repetidas", () => {
  assert.equal(isValidCpf("111.111.111-11"), false);
  assert.equal(isValidCpf("00000000000"), false);
});

// CENÁRIO: valores curtos, vazios, undefined ou null.
// Prova que a função não quebra (não dá erro) com entradas estranhas: só responde false.
test("rejeita tamanho incorreto e valores vazios", () => {
  assert.equal(isValidCpf("123"), false);
  assert.equal(isValidCpf(""), false);
  assert.equal(isValidCpf(undefined), false);
  assert.equal(isValidCpf(null), false);
});
