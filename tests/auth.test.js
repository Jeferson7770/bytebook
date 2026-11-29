const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes, validCheckout, sessionCookie } = require("./helpers/fakes");

let server;
let base;
let fakes;

const json = (path, body, cookie) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });
const get = (path, cookie, options = {}) =>
  fetch(base + path, { headers: cookie ? { Cookie: cookie } : {}, ...options });

before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  fakes = installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const ana = { name: "Ana Souza", email: "ana@email.com", password: "senha-segura-1" };
const bruno = { name: "Bruno Lima", email: "bruno@email.com", password: "outra-senha-2" };
let anaCookie;
let brunoCookie;

test("cadastro cria o usuário, abre a sessão e guarda só o hash da senha", async () => {
  const res = await json("/api/auth/register", ana);
  assert.equal(res.status, 201);

  const body = await res.json();
  assert.deepEqual(Object.keys(body.data.user).sort(), ["email", "id", "name"]);
  assert.ok(!JSON.stringify(body).includes(ana.password));

  const stored = fakes.users.find((u) => u.email === ana.email);
  assert.ok(stored.password_hash.startsWith("scrypt$"));
  assert.ok(!stored.password_hash.includes(ana.password));

  anaCookie = sessionCookie(res);
  assert.ok(anaCookie, "deve definir o cookie de sessão");
});

test("o cookie de sessão é HttpOnly e SameSite=Lax", async () => {
  const res = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const raw = res.headers.getSetCookie().find((c) => c.startsWith("sid="));
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.match(raw, /Max-Age=\d+/i);
});

test("no banco só fica o hash do token da sessão (não o token do cookie)", async () => {
  const token = decodeURIComponent(anaCookie.split("=")[1]);
  assert.ok(fakes.sessions.size >= 1);
  assert.ok(!fakes.sessions.has(token));
});

test("cadastro com e-mail repetido responde 409 (maiúsculas não importam)", async () => {
  const res = await json("/api/auth/register", {
    ...ana,
    email: "ANA@Email.com",
  });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error.code, "EMAIL_IN_USE");
});

test("cadastro valida nome, e-mail e senha (mínimo 8 caracteres)", async () => {
  const res = await json("/api/auth/register", {
    name: "Jo",
    email: "invalido",
    password: "curta",
  });
  assert.equal(res.status, 400);
  const fields = (await res.json()).error.details.map((d) => d.field).sort();
  assert.deepEqual(fields, ["email", "name", "password"]);
});

test("login com senha errada e com e-mail inexistente dão a mesma resposta", async () => {
  const wrongPassword = await json("/api/auth/login", {
    email: ana.email,
    password: "senha-errada-123",
  });
  const unknownEmail = await json("/api/auth/login", {
    email: "ninguem@email.com",
    password: "senha-errada-123",
  });
  assert.equal(wrongPassword.status, 401);
  assert.equal(unknownEmail.status, 401);
  assert.deepEqual(await wrongPassword.json(), await unknownEmail.json());
});

test("/api/auth/me devolve o usuário logado e 401 sem sessão", async () => {
  const withSession = await get("/api/auth/me", anaCookie);
  assert.equal(withSession.status, 200);
  assert.equal((await withSession.json()).data.user.email, ana.email);

  const anonymous = await get("/api/auth/me");
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error.code, "UNAUTHENTICATED");
});

test("cookie falso ou adulterado não autentica", async () => {
  const res = await get("/api/auth/me", "sid=token-inventado");
  assert.equal(res.status, 401);
});

test("sessão expirada deixa de valer", async () => {
  const login = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const cookie = sessionCookie(login);
  assert.equal((await get("/api/auth/me", cookie)).status, 200);

  const newest = [...fakes.sessions.values()].pop();
  newest.expiresAt = new Date(Date.now() - 1000);
  assert.equal((await get("/api/auth/me", cookie)).status, 401);
  assert.equal((await get("/api/auth/me", anaCookie)).status, 200);
});

test("logout encerra a sessão: o cookie antigo para de funcionar", async () => {
  const login = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const cookie = sessionCookie(login);
  assert.equal((await get("/api/auth/me", cookie)).status, 200);

  const out = await json("/api/auth/logout", {}, cookie);
  assert.equal(out.status, 200);
  assert.equal((await get("/api/auth/me", cookie)).status, 401);
});

test("histórico exige login: API responde 401 e a página redireciona", async () => {
  const api = await get("/api/me/payments");
  assert.equal(api.status, 401);

  const page = await get("/pedidos", null, { redirect: "manual" });
  assert.equal(page.status, 302);
  assert.match(page.headers.get("location"), /^\/entrar/);
});

test("compra logada entra no histórico; a de outro usuário não; visitante não compra", async () => {
  const reg = await json("/api/auth/register", bruno);
  brunoCookie = sessionCookie(reg);

  const anaPurchase = await (await json("/api/payments", validCheckout(), anaCookie)).json();
  const brunoPurchase = await (await json("/api/payments", validCheckout(), brunoCookie)).json();
  const guest = await json("/api/payments", validCheckout());
  assert.equal(guest.status, 401);

  const anaHistory = await (await get("/api/me/payments", anaCookie)).json();
  const references = anaHistory.data.map((p) => p.reference);
  assert.ok(references.includes(anaPurchase.data.reference));
  assert.ok(!references.includes(brunoPurchase.data.reference));
  assert.equal(anaHistory.data.length, 1, "só a compra da Ana");

  const item = anaHistory.data.find((p) => p.reference === anaPurchase.data.reference);
  assert.deepEqual(Object.keys(item).sort(), [
    "amountCents",
    "createdAt",
    "pixCode",
    "productName",
    "reference",
    "status",
  ]);
  assert.equal(item.amountCents, 4990);
  assert.equal(item.status, "PENDING");
  assert.ok(item.pixCode, "pendente mostra o código Pix");
});

test("o userId enviado no corpo é ignorado: o dono vem da sessão", async () => {
  const brunoId = fakes.users.find((u) => u.email === bruno.email).id;
  const res = await json(
    "/api/payments",
    { ...validCheckout(), userId: brunoId },
    anaCookie,
  );
  const { data } = await res.json();
  const saved = fakes.rows.find((r) => r.reference === data.reference);
  assert.equal(saved.user_id, fakes.users.find((u) => u.email === ana.email).id);
});

test("no histórico, depois de pago o código Pix deixa de aparecer", async () => {
  const created = await (await json("/api/payments", validCheckout(), anaCookie)).json();
  await json(`/api/payments/${created.data.reference}/simulate-approval`, {});

  const history = await (await get("/api/me/payments", anaCookie)).json();
  const item = history.data.find((p) => p.reference === created.data.reference);
  assert.equal(item.status, "PAID");
  assert.equal(item.pixCode, null);
});

test("páginas: /entrar e /cadastro abrem; /pedidos lista as compras do usuário", async () => {
  assert.equal((await get("/entrar")).status, 200);
  assert.equal((await get("/cadastro")).status, 200);

  const orders = await get("/pedidos", anaCookie);
  assert.equal(orders.status, 200);
  const html = await orders.text();
  assert.match(html, /Meus pedidos/);
  assert.match(html, /Ebook Dev Fullstack/);
  assert.ok(!html.includes("bruno@email.com"));

  const loggedLogin = await get("/entrar", anaCookie, { redirect: "manual" });
  assert.equal(loggedLogin.status, 302);
});
