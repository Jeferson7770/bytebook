const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { setupEnv, installFakes } = require("./helpers/fakes");

let server;
let base;

before(async () => {
  setupEnv({ JUNTOSEFAZ_SANDBOX_MOCK: "true" });
  installFakes();
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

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
