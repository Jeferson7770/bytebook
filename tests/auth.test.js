// TESTES DE AUTENTICAÇÃO E HISTÓRICO
// Cobrem: cadastro, login, cookie de sessão, logout, proteção das rotas e o histórico de compras.
// Como funciona: app real em porta livre + banco falso (fakes.users, fakes.sessions, fakes.rows).
// ATENÇÃO: os testes aqui dependem da ORDEM (a Ana é cadastrada no 1º teste e reaproveitada nos seguintes).

// Testes de autenticação (cadastro, login, sessão, logout) e do histórico de compras.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes, validCheckout, sessionCookie } = require("./helpers/fakes");

// Variáveis: servidor de teste, endereço e o banco falso.
let server;
let base;
let fakes;

// Atalho: POST com JSON, opcionalmente enviando um cookie (para agir "como usuário logado").
const json = (path, body, cookie) =>
  fetch(base + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });
// Atalho: GET, opcionalmente com cookie e opções (ex.: redirect manual para ver o redirecionamento).
const get = (path, cookie, options = {}) =>
  fetch(base + path, { headers: cookie ? { Cookie: cookie } : {}, ...options });

// ANTES DOS TESTES: ambiente de teste, banco falso e app aberto em porta livre.
before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  fakes = installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

// DEPOIS DOS TESTES: desliga o servidor.
after(() => server.close());

// Dois usuários fictícios para os testes, e variáveis para guardar o cookie de sessão de cada um.
const ana = { name: "Ana Souza", email: "ana@email.com", password: "senha-segura-1" };
const bruno = { name: "Bruno Lima", email: "bruno@email.com", password: "outra-senha-2" };
let anaCookie;
let brunoCookie;

// CENÁRIO: Ana se cadastra.
// Prova: 201; a resposta traz só id, name e email (nunca a senha); no "banco" a senha é um hash scrypt;
// e o servidor devolve o cookie de sessão (guardado em anaCookie).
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

// CENÁRIO: Ana faz login e olhamos o cabeçalho Set-Cookie.
// Prova: HttpOnly (JavaScript não lê), SameSite=Lax (barra CSRF) e Max-Age (validade).
test("o cookie de sessão é HttpOnly e SameSite=Lax", async () => {
  const res = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const raw = res.headers.getSetCookie().find((c) => c.startsWith("sid="));
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.match(raw, /Max-Age=\d+/i);
});

// CENÁRIO: comparamos o token do cookie com o que ficou na tabela de sessões.
// Prova: o banco guarda só o HASH do token; o token em si não está lá (vazamento do banco não entrega sessões).
test("no banco só fica o hash do token da sessão (não o token do cookie)", async () => {
  const token = decodeURIComponent(anaCookie.split("=")[1]);
  assert.ok(fakes.sessions.size >= 1);
  assert.ok(!fakes.sessions.has(token));
});

// CENÁRIO: cadastrar de novo o e-mail da Ana, escrito com maiúsculas.
// Prova: 409 EMAIL_IN_USE (e-mail é tratado em minúsculas, então não dá para duplicar).
test("cadastro com e-mail repetido responde 409 (maiúsculas não importam)", async () => {
  const res = await json("/api/auth/register", {
    ...ana,
    email: "ANA@Email.com",
  });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error.code, "EMAIL_IN_USE");
});

// CENÁRIO: nome curto, e-mail inválido e senha de 5 letras.
// Prova: 400 listando os 3 campos com erro.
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

// CENÁRIO: senha errada para um e-mail real e senha errada para um e-mail que não existe.
// Prova: as respostas são idênticas (401), então ninguém descobre quais e-mails têm conta.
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

// CENÁRIO: perguntar "quem sou eu?" com e sem cookie.
// Prova: com sessão devolve a Ana (200); sem sessão dá 401 UNAUTHENTICATED.
test("/api/auth/me devolve o usuário logado e 401 sem sessão", async () => {
  const withSession = await get("/api/auth/me", anaCookie);
  assert.equal(withSession.status, 200);
  assert.equal((await withSession.json()).data.user.email, ana.email);

  const anonymous = await get("/api/auth/me");
  assert.equal(anonymous.status, 401);
  assert.equal((await anonymous.json()).error.code, "UNAUTHENTICATED");
});

// CENÁRIO: mandar um cookie sid inventado.
// Prova: não autentica (401). Não basta ter um cookie, ele precisa existir no servidor.
test("cookie falso ou adulterado não autentica", async () => {
  const res = await get("/api/auth/me", "sid=token-inventado");
  assert.equal(res.status, 401);
});

// CENÁRIO: faz login, depois "envelhecemos" só essa sessão no banco falso.
// Prova: a sessão vencida dá 401, mas a sessão original da Ana continua válida.
test("sessão expirada deixa de valer", async () => {
  const login = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const cookie = sessionCookie(login);
  assert.equal((await get("/api/auth/me", cookie)).status, 200);

  // expira só a sessão recém-criada (a última inserida), sem afetar as dos outros testes
  const newest = [...fakes.sessions.values()].pop();
  newest.expiresAt = new Date(Date.now() - 1000);
  assert.equal((await get("/api/auth/me", cookie)).status, 401);
  assert.equal((await get("/api/auth/me", anaCookie)).status, 200);
});

// CENÁRIO: faz login, confere que funciona, faz logout e tenta usar o mesmo cookie.
// Prova: o logout apaga a sessão no servidor, então o cookie antigo para de valer (de verdade).
test("logout encerra a sessão: o cookie antigo para de funcionar", async () => {
  const login = await json("/api/auth/login", { email: ana.email, password: ana.password });
  const cookie = sessionCookie(login);
  assert.equal((await get("/api/auth/me", cookie)).status, 200);

  const out = await json("/api/auth/logout", {}, cookie);
  assert.equal(out.status, 200);
  assert.equal((await get("/api/auth/me", cookie)).status, 401);
});

// CENÁRIO: abrir o histórico sem estar logado.
// Prova: a API responde 401 e a página /pedidos redireciona (302) para /entrar.
test("histórico exige login: API responde 401 e a página redireciona", async () => {
  const api = await get("/api/me/payments");
  assert.equal(api.status, 401);

  const page = await get("/pedidos", null, { redirect: "manual" });
  assert.equal(page.status, 302);
  assert.match(page.headers.get("location"), /^\/entrar/);
});

// CENÁRIO: Ana compra logada, Bruno compra logado e um visitante tenta comprar sem conta (401).
// Prova: o histórico da Ana tem SÓ a compra dela (não a do Bruno),
// com exatamente os campos públicos esperados e o código Pix visível porque está PENDING.
test("compra logada entra no histórico; a de outro usuário não; visitante não compra", async () => {
  const reg = await json("/api/auth/register", bruno);
  brunoCookie = sessionCookie(reg);

  // Ana compra logada, Bruno compra logado, e um visitante é barrado (comprar exige conta)
  const anaPurchase = await (await json("/api/payments", validCheckout(), anaCookie)).json();
  const brunoPurchase = await (await json("/api/payments", validCheckout(), brunoCookie)).json();
  const guest = await json("/api/payments", validCheckout()); // visitante: não pode comprar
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

// CENÁRIO: Ana compra, mas manda no corpo o userId do Bruno (tentativa de fraude).
// Prova: o pedido fica no nome da Ana, porque o dono vem SEMPRE da sessão.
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

// CENÁRIO: Ana compra e aprova o pagamento.
// Prova: no histórico o status é PAID e o código Pix some (pixCode = null).
test("no histórico, depois de pago o código Pix deixa de aparecer", async () => {
  const created = await (await json("/api/payments", validCheckout(), anaCookie)).json();
  await json(`/api/payments/${created.data.reference}/simulate-approval`, {});

  const history = await (await get("/api/me/payments", anaCookie)).json();
  const item = history.data.find((p) => p.reference === created.data.reference);
  assert.equal(item.status, "PAID");
  assert.equal(item.pixCode, null);
});

// CENÁRIO: abrir /entrar, /cadastro e /pedidos.
// Prova: as páginas abrem; /pedidos mostra as compras da Ana e NENHUM dado do Bruno;
// e quem já está logado é redirecionado ao sair de /entrar.
test("páginas: /entrar e /cadastro abrem; /pedidos lista as compras do usuário", async () => {
  assert.equal((await get("/entrar")).status, 200);
  assert.equal((await get("/cadastro")).status, 200);

  const orders = await get("/pedidos", anaCookie);
  assert.equal(orders.status, 200);
  const html = await orders.text();
  assert.match(html, /Meus pedidos/);
  assert.match(html, /Ebook Dev Fullstack/);
  assert.ok(!html.includes("bruno@email.com"));

  // logado, /entrar leva direto ao histórico
  const loggedLogin = await get("/entrar", anaCookie, { redirect: "manual" });
  assert.equal(loggedLogin.status, 302);
});
