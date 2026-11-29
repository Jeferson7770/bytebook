// TESTES DA API (ponta a ponta, sem banco real)
// Como funciona: o app sobe de verdade numa porta livre e os testes fazem requisições HTTP reais (fetch).
// O banco é falso (em memória) e o gateway está em modo mock; todo o resto do código roda de verdade.
// Cobre: páginas, segurança, /health, criar/consultar pagamento, validações, erros e aprovação simulada.

// Testes da API (rotas, validação, erros e fluxo de status) com o gateway em modo simulado.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes, validCheckout } = require("./helpers/fakes");

// Variáveis: o servidor de teste, o endereço dele e o banco falso (para espiar o que foi gravado).
let server;
let base;
let fakes;
// Cookie de sessão da Maria, criada no `before` (compra exige conta).
let cookie = null;

// Atalho para enviar POST com JSON. O 3º parâmetro (raw) permite mandar texto cru, para testar JSON quebrado.
// Por padrão envia o cookie da Maria (usuária logada): comprar exige login.
// Para testar como visitante, passe `anonymous = true`.
const post = (path, body, raw, anonymous = false) =>
  fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(!anonymous && cookie ? { Cookie: cookie } : {}),
    },
    body: raw !== undefined ? raw : JSON.stringify(body),
  });

// ANTES DOS TESTES: ambiente de teste com mock ligado, banco falso instalado e app aberto em porta livre.
before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  fakes = installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;

  // Cria a conta da Maria e guarda o cookie para os testes de compra.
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

// DEPOIS DOS TESTES: desliga o servidor.
after(() => server.close());

// CENÁRIO: abrir a página de vendas e a de checkout.
// Prova que as duas respondem 200 e têm o conteúdo esperado (nome do ebook e o formulário).
test("GET / mostra a página de vendas; /checkout exige login e mostra o formulário", async () => {
  const home = await fetch(base + "/");
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Ebook Dev Fullstack/);

  // Sem login, /checkout manda para /entrar e volta ao checkout depois.
  const anon = await fetch(base + "/checkout", { redirect: "manual" });
  assert.equal(anon.status, 302);
  assert.equal(anon.headers.get("location"), "/entrar?next=/checkout");

  // Logada, abre o formulário e mostra os dados da conta (sem pedir nome/e-mail de novo).
  const checkout = await fetch(base + "/checkout", { headers: { Cookie: cookie } });
  assert.equal(checkout.status, 200);
  const html = await checkout.text();
  assert.match(html, /id="checkoutForm"/);
  assert.match(html, /Maria Silva/);
  assert.match(html, /maria@email.com/);
  assert.ok(!html.includes('id="customerName"'), "não pede o nome de novo");
});

// CENÁRIO: olhar os cabeçalhos HTTP de uma página.
// Prova que o Helmet está ativo: existe CSP (política de segurança) e nosniff.
test("envia cabeçalhos de segurança (Helmet/CSP)", async () => {
  const res = await fetch(base + "/");
  assert.ok(res.headers.get("content-security-policy"));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
});

// CENÁRIO: o banco "cai" de propósito (healthy = false).
// Prova que /health responde 200 quando tudo está bem e 503 quando o banco está fora.
test("GET /health responde ok e 503 quando o banco cai", async () => {
  const ok = await fetch(base + "/health");
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { status: "ok" });

  fakes.db.healthy = false;
  const down = await fetch(base + "/health");
  fakes.db.healthy = true;
  assert.equal(down.status, 503);
});

// CENÁRIO: tentar comprar sem estar logado (visitante).
// Prova: 401 UNAUTHENTICATED. Como em um e-commerce comum, comprar exige conta.
test("comprar sem login responde 401", async () => {
  const res = await post("/api/payments", validCheckout(), undefined, true);
  assert.equal(res.status, 401);
  assert.equal((await res.json()).error.code, "UNAUTHENTICATED");
});

// CENÁRIO: o cliente manda customerName/customerEmail no corpo, com dados de outra pessoa.
// Prova: são ignorados; o pedido grava o nome e o e-mail da CONTA logada.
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

// CENÁRIO: criar um pagamento válido.
// Prova: 201, referência REF-uuid, status PENDING, valor 4990 e código Pix.
// E que a resposta NÃO contém e-mail, CPF nem nome do cliente (privacidade).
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

// CENÁRIO: o "cliente malicioso" manda amount/amountCents/priceCents = 1.
// Prova que o preço continua 4990 (vem do servidor) e que o CPF é gravado só com dígitos.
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
  assert.equal(saved.customer_document, "52998224725"); // só dígitos no banco
});

// CENÁRIO: CPF falso (111.111.111-11).
// Prova: 400 VALIDATION_ERROR apontando o campo customerDocument (a tela mostra o erro no campo certo).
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

// CENÁRIO: productId que não existe no catálogo.
// Prova: 404 com o código PRODUCT_NOT_FOUND.
test("rejeita produto inexistente com 404", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    productId: "nao-existe",
  });
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error.code, "PRODUCT_NOT_FOUND");
});

// CENÁRIO: corpo da requisição que não é JSON.
// Prova: 400 (e não um erro 500 feio) com resposta no formato padrão.
test("rejeita JSON malformado com 400", async () => {
  const res = await post("/api/payments", null, "{nao e json");
  assert.equal(res.status, 400);
  assert.equal((await res.json()).success, false);
});

// CENÁRIO: corpo com 11 KB de letras.
// Prova: o limite de 10 KB funciona (413) e protege o servidor de requisições gigantes.
test("rejeita corpo maior que 10 KB com 413", async () => {
  const res = await post("/api/payments", {
    ...validCheckout(),
    productId: "A".repeat(11 * 1024),
  });
  assert.equal(res.status, 413);
});

// CENÁRIO: criar um pagamento e consultá-lo pela referência.
// Prova: 200, a mesma referência e status PENDING.
test("GET /api/payments/:reference consulta o pagamento", async () => {
  const created = await (await post("/api/payments", validCheckout())).json();
  const { reference } = created.data;

  const res = await fetch(`${base}/api/payments/${reference}`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.reference, reference);
  assert.equal(body.data.status, "PENDING");
});

// CENÁRIO: consultar uma referência de formato errado e outra bem formada, mas que não existe.
// Prova que as duas respostas são IGUAIS (404), então ninguém descobre quais referências existem.
test("referência inválida ou inexistente responde 404 igual (não revela nada)", async () => {
  const malformed = await fetch(`${base}/api/payments/123`);
  const unknown = await fetch(
    `${base}/api/payments/REF-00000000-0000-0000-0000-000000000000`,
  );
  assert.equal(malformed.status, 404);
  assert.equal(unknown.status, 404);
  assert.deepEqual(await malformed.json(), await unknown.json());
});

// CENÁRIO: aprovar um pagamento e depois aprovar/consultar de novo.
// Prova: vira PAID e continua PAID (um status final nunca volta atrás).
test("simulate-approval muda para PAID e o status final não volta atrás", async () => {
  const created = await (await post("/api/payments", validCheckout())).json();
  const { reference } = created.data;

  const approve = await post(`/api/payments/${reference}/simulate-approval`, {});
  assert.equal(approve.status, 200);
  assert.equal((await approve.json()).data.status, "PAID");

  // repetir a aprovação ou consultar de novo mantém PAID
  const again = await post(`/api/payments/${reference}/simulate-approval`, {});
  assert.equal((await again.json()).data.status, "PAID");
  const status = await (await fetch(`${base}/api/payments/${reference}`)).json();
  assert.equal(status.data.status, "PAID");
});

// CENÁRIO: abrir um endereço que não existe.
// Prova: 404 no mesmo formato de erro padrão ({ success: false, ... }).
test("rota inexistente responde 404 no formato padrão de erro", async () => {
  const res = await fetch(base + "/api/nao-existe");
  assert.equal(res.status, 404);
  assert.equal((await res.json()).success, false);
});
