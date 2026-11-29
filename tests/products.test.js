// TESTE DO CATÁLOGO DE PRODUTOS (src/config/products.js)
// O que é: o preço mora no servidor, nunca no navegador. Aqui conferimos esse catálogo.
// Por que importa: se o produto ou o preço estiverem errados, cobramos o valor errado.

const test = require("node:test");
const assert = require("node:assert/strict");
const { getProduct, getDefaultProduct } = require("../src/config/products");

// CENÁRIO: pegamos o produto padrão.
// Prova que tem nome e que o preço é um número inteiro positivo em centavos (4990 = R$ 49,90), sem erro de arredondamento.
test("produto padrão existe e tem preço positivo em centavos inteiros", () => {
  const product = getDefaultProduct();
  assert.ok(product.name);
  assert.ok(Number.isInteger(product.priceCents));
  assert.ok(product.priceCents > 0);
});

// CENÁRIO: pedimos um id que não existe.
// Prova que a resposta é null (e não um erro ou um produto qualquer).
test("produto inexistente retorna null", () => {
  assert.equal(getProduct("nao-existe"), null);
});

// CENÁRIO: pedimos "__proto__" e "constructor", nomes que todo objeto JavaScript já tem.
// Prova que ninguém consegue "enganar" o catálogo com esses nomes.
test("não resolve chaves herdadas do protótipo", () => {
  assert.equal(getProduct("__proto__"), null);
  assert.equal(getProduct("constructor"), null);
});
