// TESTE DA TRADUÇÃO DE STATUS (src/utils/paymentStatus.js)
// O que é: o gateway fala "approved", "declined"...; nós usamos PENDING, PAID, FAILED, EXPIRED, CANCELED.
// Por que importa: se a tradução errar, um pedido pode aparecer como "Pago" sem ter sido pago.

const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizeStatus, STATUSES } = require("../src/utils/paymentStatus");

// CENÁRIO: approved, captured e confirmed (até com espaços) viram PAID.
// Prova que todas as formas de "aprovado" do gateway são entendidas.
test("normaliza status de aprovação do gateway para PAID", () => {
  assert.equal(normalizeStatus("approved"), "PAID");
  assert.equal(normalizeStatus("captured"), "PAID");
  assert.equal(normalizeStatus(" confirmed "), "PAID");
});

// CENÁRIO: declined/failed -> FAILED, expired -> EXPIRED, cancelled (com dois L) -> CANCELED.
// Prova a tradução de cada status final.
test("normaliza recusas, expiração e cancelamento", () => {
  assert.equal(normalizeStatus("declined"), "FAILED");
  assert.equal(normalizeStatus("failed"), "FAILED");
  assert.equal(normalizeStatus("expired"), "EXPIRED");
  assert.equal(normalizeStatus("cancelled"), "CANCELED");
});

// CENÁRIO: status que não conhecemos (updated, algo-novo, vazio, null).
// Prova a regra de segurança: na dúvida fica PENDING, nunca PAID.
test("status desconhecido ou ausente vira PENDING", () => {
  assert.equal(normalizeStatus("updated"), "PENDING");
  assert.equal(normalizeStatus("algo-novo"), "PENDING");
  assert.equal(normalizeStatus(undefined), "PENDING");
  assert.equal(normalizeStatus(null), "PENDING");
});

// CENÁRIO: vários textos aleatórios passam pela função.
// Prova que a resposta é SEMPRE um dos 5 status aceitos pela tabela do banco (CHECK).
test("todo resultado é um status válido da tabela", () => {
  for (const raw of ["approved", "declined", "expired", "cancelled", "pending", "x"]) {
    assert.ok(STATUSES.includes(normalizeStatus(raw)));
  }
});
