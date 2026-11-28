const test = require("node:test");
const assert = require("node:assert/strict");
const { getProduct, getDefaultProduct } = require("../src/config/products");

test("produto padrão existe e tem preço positivo em centavos inteiros", () => {
  const product = getDefaultProduct();
  assert.ok(product.name);
  assert.ok(Number.isInteger(product.priceCents));
  assert.ok(product.priceCents > 0);
});

test("produto inexistente retorna null", () => {
  assert.equal(getProduct("nao-existe"), null);
});

test("não resolve chaves herdadas do protótipo", () => {
  assert.equal(getProduct("__proto__"), null);
  assert.equal(getProduct("constructor"), null);
});
