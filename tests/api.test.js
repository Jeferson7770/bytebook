const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes, validCheckout } = require("./helpers/fakes");

let server;
let base;
let fakes;
let cookie = null;

const post = (path, body, raw, anonymous = false) =>
  fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!anonymous && cookie ? { Cookie: cookie } : {}),
    },
    body: raw !== undefined ? raw : JSON.stringify(body),
  });

before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  fakes = installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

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

after(() => server.close());

test("GET / mostra a página de vendas; /checkout exige login e mostra o formulário", async () => {
  const home = await fetch(base + "/");
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Ebook Dev Fullstack/);

  const anon = await fetch(base + "/checkout", { redirect: "manual" });
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/entrar?next=/checkout");

  const checkout = await fetch(base + "/checkout", { headers: { Cookie: cookie } });
  assert.equal(checkout.status, 200);
  const html = await checkout.text();
  assert.match(html, /id="checkoutForm"/);
  assert.match(html, /Maria Silva/);
  assert.match(html, /maria@email.com/);
  assert.ok(!html.includes('id="customerName"'), "não pede o nome de novo");
});

test("envia cabeçalhos de segurança (Helmet/CSP)", async () => {
  const res = await fetch(base + "/");
  assert.ok(res.headers.get("content-security-policy"));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

test("GET /health responde ok e 503 quando o banco cai", async () => {
  const ok = await fetch(base + "/health");
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { status: "ok" });

  fakes.db.healthy = false;
  const down = await fetch(base + "/health");
  fakes.db.healthy = true;
  assert.equal(down.status, 503);
});

test("comprar sem login responde 401", async () => {
  const res = await post("/api/payments", validCheckout(), undefined, true);
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.code, "UNAUTHENTICATED");
});

test("nome e e-mail da compra vêm da conta, não do corpo da requisição", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    customerName: "Fulano Falso",
    customerEmail: "falso@email.com",
  });
  assert.equal(res.status, 201);
  const { data } = await res.json();
  const saved = fakes.rows.find((r) => r.reference === data.reference);
  assert.equal(saved.customer_name, "Maria Silva");
  assert.equal(saved.customer_email, "maria@email.com");
});

test("POST /api/payments cria o pagamento e não expõe dados pessoais", async () => {
  const res = await post("/api/payments", validCheckout());
  assert.equal(res.status, 201);

  const body = await res.json();
  assert.equal(body.success, true);
  assert.match(body.data.reference, /^REF-[0-9a-f-]{36}$/);
  assert.equal(body.data.status, "PENDING");
  assert.equal(body.data.amountCents, 4990);
  assert.ok(body.data.pixCode.startsWith("SIMULATED_PIX_NOT_PAYABLE_"));

  const json = JSON.stringify(body);
  assert.ok(!json.includes("maria@email.com"));
  assert.ok(!json.includes("52998224725"));
  assert.ok(!json.includes("Maria Silva"));
});

test("o preço enviado pelo cliente é ignorado (vem do servidor)", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    amount: 1,
    amountCents: 1,
    priceCents: 1,
  });
  assert.equal(res.status, 201);

  const { data } = await res.json();
  assert.equal(data.amountCents, 4990);
  const saved = fakes.rows.find((r) => r.reference === data.reference);
  assert.equal(saved.amount_cents, 4990);
  assert.equal(saved.customer_document, "52998224725");
});

test("rejeita dados inválidos com 400 e detalhes por campo", async () => {
  const res = await post("/api/payments", {
    productId: "ebook-fullstack",
    customerDocument: "111.111.111-11",
  });
  assert.equal(res.status, 400);

  const body = await res.json();
  assert.equal(body.success, false);
  assert.equal(body.error.code, "VALIDATION_ERROR");
  const fields = body.error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ["customerDocument"]);
});

test("rejeita produto inexistente com 404", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    productId: "nao-existe",
  });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "PRODUCT_NOT_FOUND");
});

test("rejeita JSON malformado com 400", async () => {
  const res = await post("/api/payments", null, "{nao e json");
  assert.equal(res.status, 400);
  assert.equal((await res.json()).success, false);
});

test("rejeita corpo maior que 10 KB com 413", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    productId: "A".repeat(11 * 1024),
  });
  assert.equal(res.status, 413);
});

test("GET /api/payments/:reference consulta o pagamento", async () => {
  const created = await (await post("/api/payments", validCheckout())).json();
  const { reference } = created.data;

  const res = await fetch(`${base}/api/payments/${reference}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.reference, reference);
  assert.equal(body.data.status, "PENDING");
});

test("referência inválida ou inexistente responde 404 igual (não revela nada)", async () => {
  const malformed = await fetch(`${base}/api/payments/123`);
  const unknown = await fetch(
    `${base}/api/payments/REF-00000000-0000-0000-0000-000000000000`,
  );
  assert.equal(malformed.status, 404);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await malformed.json(), await unknown.json());
});

test("simulate-approval muda para PAID e o status final não volta atrás", async () => {
  const created = await (await post("/api/payments", validCheckout())).json();
  const { reference } = created.data;

  const approve = await post(`/api/payments/${reference}/simulate-approval`, {});
  assert.equal(approve.status, 200);
  assert.equal((await approve.json()).data.status, "PAID");

  const again = await post(`/api/payments/${reference}/simulate-approval`, {});
  assert.equal((await again.json()).data.status, "PAID");
  const status = await (await fetch(`${base}/api/payments/${reference}`)).json();
  assert.equal(status.data.status, "PAID");
});

test("rota inexistente responde 404 no formato padrão de erro", async () => {
  const res = await fetch(base + "/api/nao-existe");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).success, false);
});

test("simulação de aprovação: desligada em produção, salvo ENABLE_SANDBOX_TOOLS", () => {
  const env = require("../src/config/env");
  const service = require("../src/services/checkoutService");
  const original = { nodeEnv: env.nodeEnv, sandboxTools: env.sandboxTools };
  try {
    env.nodeEnv = "development";
    assert.equal(service.isSandboxToolsEnabled(), true);
    env.nodeEnv = "production";
    env.sandboxTools = false;
    assert.equal(service.isSandboxToolsEnabled(), false);
    env.sandboxTools = true;
    assert.equal(service.isSandboxToolsEnabled(), true);
  } finally {
    Object.assign(env, original);
  }
});
