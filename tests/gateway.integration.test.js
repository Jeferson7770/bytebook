// TESTE DE INTEGRAÇÃO COM O GATEWAY
// Aqui NÃO usamos o gateway de verdade. Ligamos um servidorzinho HTTP local que finge ser o Juntos Se Faz,
// e o nosso app conversa com ele por HTTP real. Assim conferimos exatamente o que o app ENVIA
// (token, valor, campos) e como ele REAGE (aprovado, limite de consultas, falha). Sem internet, sem token.

// Testa a integração real com o gateway: um servidor HTTP local faz o papel do
// Juntos Se Faz, e conferimos exatamente o que a aplicação envia e como reage.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { setupEnv, installFakes, validCheckout } = require("./helpers/fakes");

// Variáveis: o gateway falso, o nosso app, o endereço do app e os dados do banco falso.
let gatewayServer;
let appServer;
let base;
let fakes;
// calls = "caderno" onde o gateway falso anota cada chamada que recebe (método, URL, token, corpo).
const calls = [];
// gateway = botões que o teste liga/desliga: fazer a criação falhar e escolher o status devolvido.
const gateway = { createFails: false, paymentStatus: "pending" };

// ANTES DOS TESTES: 1) sobe o gateway falso; 2) configura o ambiente apontando para ele (mock desligado,
// token de teste); 3) instala o banco falso; 4) abre o nosso app.
before(async () => {
  // (a seguir) O gateway falso: lê o pedido, anota em `calls` e responde como a documentação v1 descreve.
  // Gateway falso, seguindo a documentação v1 (/payments, /payments/:id, /payments/:id/approve)
  gatewayServer = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      calls.push({
        method: req.method,
        url: req.url,
        auth: req.headers.authorization,
        body: raw ? JSON.parse(raw) : null,
      });
      const send = (status, payload) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(payload));
      };
      if (req.method === "POST" && req.url === "/payments") {
        return gateway.createFails
          ? send(500, { error: "falha interna" })
          : send(201, { id: "pay_123", status: "pending", pix_code: "000201FAKEPIX" });
      }
      if (req.method === "GET" && req.url === "/payments/pay_123") {
        return send(200, { id: "pay_123", status: gateway.paymentStatus });
      }
      if (req.method === "POST" && req.url === "/payments/pay_123/approve") {
        return send(200, { id: "pay_123", status: "approved" });
      }
      send(404, { error: "not found" });
    });
  });
  await new Promise((resolve) => gatewayServer.listen(0, "127.0.0.1", resolve));

  setupEnv({
    JUNTOSEFAZ_SANDBOX_MOCK: "false",
    JUNTOSEFAZ_API_KEY: "token-de-teste",
    JUNTOSEFAZ_BASE_URL: `http://127.0.0.1:${gatewayServer.address().port}`,
  });
  fakes = installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    appServer = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${appServer.address().port}`;

  // Conta da Maria (nome e e-mail dela vão ao gateway, vindos da conta).
  const reg = await fetch(base + "/api/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Maria Silva",
      email: "maria@email.com",
      password: "senha-segura-123",
    }),
  });
  cookie = reg.headers.getSetCookie().find((c) => c.startsWith("sid=")).split(";")[0];
});

// DEPOIS DOS TESTES: desliga os dois servidores.
after(() => {
  appServer.close();
  gatewayServer.close();
});

// Atalho: faz uma compra válida no nosso app (POST /api/payments).
// Comprar exige login: usa o cookie da Maria, criada no `before`.
let cookie = null;
const create = () =>
  fetch(base + "/api/payments", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(validCheckout()),
  });

// CENÁRIO: criar um pagamento.
// Confere o que o app mandou ao gateway: token "Bearer", valor em REAIS (49.9, não 4990), moeda BRL,
// método pix, referência REF-..., e que o CPF NÃO foi enviado. Depois confere o Pix devolvido ao cliente.
test("envia ao gateway: Bearer, valor em reais, Pix, sem CPF", async () => {
  calls.length = 0;
  const res = await create();
  assert.equal(res.status, 201);

  const call = calls.find((c) => c.method === "POST" && c.url === "/payments");
  assert.ok(call, "o app deve chamar POST /payments");
  assert.equal(call.auth, "Bearer token-de-teste");
  assert.equal(call.body.amount, 49.9); // reais, não 4990 centavos
  assert.equal(call.body.currency, "BRL");
  assert.equal(call.body.method, "pix");
  assert.match(call.body.reference, /^REF-/);
  assert.equal(call.body.name, "Maria Silva"); // nome e e-mail vêm da conta
  assert.equal(call.body.email, "maria@email.com");
  assert.ok(!JSON.stringify(call.body).includes("52998224725"), "o CPF não vai ao gateway");

  const { data } = await res.json();
  assert.equal(data.pixCode, "000201FAKEPIX");
  assert.equal(data.status, "PENDING");
});

// CENÁRIO: o gateway passa a responder "approved".
// Prova que ao consultar o pagamento o app chama GET /payments/:id e muda o pedido para PAID.
test("consulta o gateway e muda para PAID quando ele aprova", async () => {
  const { data } = await (await create()).json();
  gateway.paymentStatus = "approved";
  calls.length = 0;

  const res = await fetch(`${base}/api/payments/${data.reference}`);
  assert.equal((await res.json()).data.status, "PAID");
  assert.ok(calls.some((c) => c.method === "GET" && c.url === "/payments/pay_123"));
  gateway.paymentStatus = "pending";
});

// CENÁRIO: a tela pergunta 4 vezes seguidas.
// Prova que o app só pergunta ao gateway 1 vez (limite de 1 a cada 15 s por pagamento) e nas outras devolve o status salvo.
// Importa porque o gateway aceita só 120 requisições por minuto.
test("limita as consultas ao gateway (no máximo 1 a cada 15 s por pagamento)", async () => {
  const { data } = await (await create()).json();
  calls.length = 0;

  for (let i = 0; i < 4; i++) {
    const res = await fetch(`${base}/api/payments/${data.reference}`);
    assert.equal((await res.json()).data.status, "PENDING");
  }
  const checks = calls.filter((c) => c.method === "GET");
  assert.equal(checks.length, 1);
});

// CENÁRIO: botão "Simular pagamento aprovado".
// Prova que o app chama POST /payments/:id/approve no gateway e o pedido vira PAID.
test("simulate-approval chama POST /payments/:id/approve", async () => {
  const { data } = await (await create()).json();
  calls.length = 0;

  const res = await fetch(`${base}/api/payments/${data.reference}/simulate-approval`, {
    method: "POST",
  });
  assert.equal((await res.json()).data.status, "PAID");
  assert.ok(calls.some((c) => c.method === "POST" && c.url === "/payments/pay_123/approve"));
});

// CENÁRIO: o gateway responde erro 500 ao criar o pagamento.
// Prova que o app responde 502 GATEWAY_ERROR, marca a transação como FAILED e NÃO vaza o token na resposta.
test("se o gateway falhar: responde 502, marca FAILED e não vaza o token", async () => {
  gateway.createFails = true;
  const res = await create();
  gateway.createFails = false;

  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.error.code, "GATEWAY_ERROR");
  assert.ok(!JSON.stringify(body).includes("token-de-teste"));

  const failed = fakes.rows.filter((r) => r.status === "FAILED");
  assert.equal(failed.length, 1);
});
