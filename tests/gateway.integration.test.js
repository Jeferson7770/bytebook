const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { setupEnv, installFakes, validCheckout } = require("./helpers/fakes");

let gatewayServer;
let appServer;
let base;
let fakes;
const calls = [];
const gateway = { createFails: false, paymentStatus: "pending" };

before(async () => {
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

after(() => {
  appServer.close();
  gatewayServer.close();
});

let cookie = null;
const create = () =>
  fetch(base + "/api/payments", {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify(validCheckout()),
  });

test("envia ao gateway: Bearer, valor em reais, Pix, sem CPF", async () => {
  calls.length = 0;
  const res = await create();
  assert.equal(res.status, 201);

  const call = calls.find((c) => c.method === "POST" && c.url === "/payments");
  assert.ok(call, "o app deve chamar POST /payments");
  assert.equal(call.auth, "Bearer token-de-teste");
  assert.equal(call.body.amount, 49.9);
  assert.equal(call.body.currency, "BRL");
  assert.equal(call.body.method, "pix");
  assert.match(call.body.reference, /^REF-/);
  assert.equal(call.body.name, "Maria Silva");
  assert.equal(call.body.email, "maria@email.com");
  assert.ok(!JSON.stringify(call.body).includes("52998224725"), "o CPF não vai ao gateway");

  const { data } = await res.json();
  assert.equal(data.pixCode, "000201FAKEPIX");
  assert.equal(data.status, "PENDING");
});

test("consulta o gateway e muda para PAID quando ele aprova", async () => {
  const { data } = await (await create()).json();
  gateway.paymentStatus = "approved";
  calls.length = 0;

  const res = await fetch(`${base}/api/payments/${data.reference}`);
  assert.equal((await res.json()).data.status, "PAID");
  assert.ok(calls.some((c) => c.method === "GET" && c.url === "/payments/pay_123"));
  gateway.paymentStatus = "pending";
});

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

test("simulate-approval chama POST /payments/:id/approve", async () => {
  const { data } = await (await create()).json();
  calls.length = 0;

  const res = await fetch(`${base}/api/payments/${data.reference}/simulate-approval`, {
    method: "POST",
  });
  assert.equal((await res.json()).data.status, "PAID");
  assert.ok(calls.some((c) => c.method === "POST" && c.url === "/payments/pay_123/approve"));
});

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
