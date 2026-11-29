// TESTE DO LIMITE DE TENTATIVAS DE LOGIN (rate limit)
// O que é: um arquivo separado de propósito. Cada arquivo de teste roda em um processo próprio,
// então este não gasta o limite (20 tentativas / 15 min) dos outros testes.
// Por que importa: protege contra quem tenta adivinhar senhas em massa (força bruta).

// Em um arquivo à parte (processo próprio) para não consumir o limite dos outros testes.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes } = require("./helpers/fakes");

// Variáveis compartilhadas: o servidor de teste e o endereço dele.
let server;
let base;

// ANTES DOS TESTES: liga o ambiente de teste, instala o banco falso e abre o app numa porta livre
// (porta 0 = o sistema escolhe uma qualquer, assim nunca dá conflito).
before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

// DEPOIS DOS TESTES: desliga o servidor para o processo poder terminar.
after(() => server.close());

// CENÁRIO: 22 logins errados seguidos.
// Prepara: loop de 22 requisições. Age: cada uma tenta entrar com senha errada.
// Confere: a 1ª é 401 (senha errada) e a última é 429 ("muitas requisições"), ou seja, o bloqueio entrou.
test("muitas tentativas de login seguidas são bloqueadas com 429", async () => {
  const statuses = [];
  for (let i = 0; i < 22; i++) {
    const res = await fetch(base + "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "alguem@email.com", password: "tentativa-errada" }),
    });
    statuses.push(res.status);
  }
  assert.equal(statuses[0], 401);
  assert.equal(statuses[statuses.length - 1], 429);
});
