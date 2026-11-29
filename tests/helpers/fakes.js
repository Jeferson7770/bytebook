// FERRAMENTAS DOS TESTES (banco falso e ambiente de teste)
//
// A IDEIA: os testes não precisam de PostgreSQL nem de internet. Em vez do banco de verdade,
// colocamos "atores de mentira" (fakes) que guardam tudo em listas na memória.
//
// A TÉCNICA (require.cache): quando o Node carrega um arquivo com require(), ele guarda o resultado
// num "caderno" chamado require.cache. Se escrevermos lá, ANTES de o app ser carregado, a resposta
// que queremos para um arquivo, então qualquer require() desse arquivo recebe o nosso falso.
// Resultado: o app roda de verdade (rotas, validação, segurança), só o banco é trocado.
// Analogia: é como trocar o cofre real por um cofre de brinquedo, sem mudar o resto da loja.

// Utilitários dos testes de API: banco em memória e variáveis de ambiente de teste.
// Os testes não precisam de PostgreSQL nem de rede.
// `path` ajuda a montar caminhos de arquivos de forma segura em qualquer sistema operacional.
const path = require("node:path");

// setupEnv: define as variáveis de ambiente para o teste (como o .env faria).
// Padrão: modo test, URL de banco fictícia, sem token e mock do gateway ligado. `overrides` troca algum valor.
// Deve ser chamada ANTES de carregar o app, pois o env.js lê isso ao ser carregado.
function setupEnv(overrides = {}) {
  Object.assign(
    process.env,
    {
      NODE_ENV: "test",
      DATABASE_URL: "postgres://teste:teste@localhost:5432/teste",
      JUNTOSEFAZ_API_KEY: "",
      JUNTOSEFAZ_SANDBOX_MOCK: "true",
    },
    overrides,
  );
}

// Coloca um "banco" e um "repositório" falsos no cache de módulos do Node,
// antes de o app ser carregado. O resto do código roda de verdade.
// installFakes: cria os fakes e os "planta" no require.cache. Devolve as listas para os testes espiarem:
//  rows = transações, users = usuários, sessions = sessões, db = interruptor para simular banco fora do ar.
function installFakes() {
  // Listas em memória que fazem o papel das tabelas transactions, users e sessions.
  const rows = [];
  const users = [];
  const sessions = new Map(); // tokenHash -> { userId, expiresAt }
  // db.healthy = true/false liga e desliga o "banco" (usado no teste do /health).
  const db = { healthy: true };

  // fakeDb: substitui src/config/db.js. O `query` só responde se o banco estiver "saudável".
  // Os métodos initDatabase e closePool não fazem nada (não há banco de verdade).
  const fakeDb = {
    pool: {
      query: async () => {
        if (!db.healthy) throw new Error("banco indisponível");
        // Devolve as listas para os testes conferirem o que o app gravou.
        return { rows: [{ "?column?": 1 }] };
      },
    },
    initDatabase: async () => {},
    closePool: async () => {},
  };

  // fakeRepository: substitui transactionRepository.js (tabela transactions). Cada função imita o SQL real.
  const fakeRepository = {
    // Imita o INSERT: cria a linha sempre como PENDING e com os dados do pedido.
    async createTransaction(data) {
      const now = new Date();
      const row = {
        id: rows.length + 1,
        user_id: data.userId || null,
        reference: data.reference,
        product_name: data.productName,
        amount_cents: data.amountCents,
        customer_name: data.customerName,
        customer_email: data.customerEmail,
        customer_document: data.customerDocument,
        payment_method: data.paymentMethod,
        gateway: data.gateway || "juntosefaz",
        gateway_transaction_id: null,
        status: "PENDING",
        pix_code: null,
        created_at: now,
        updated_at: now,
      };
      rows.push(row);
      return row;
    },
    // Imita o UPDATE que guarda id do gateway, código Pix e status devolvidos pelo gateway.
    async updateGatewayData(reference, { gatewayTransactionId, pixCode, status }) {
      const row = rows.find((r) => r.reference === reference);
      if (!row) return undefined;
      Object.assign(row, {
        gateway_transaction_id: gatewayTransactionId,
        pix_code: pixCode,
        status,
        updated_at: new Date(),
      });
      return row;
    },
    // Imita o SELECT por referência: devolve a linha ou undefined.
    async findByReference(reference) {
      return rows.find((r) => r.reference === reference);
    },
    // Imita o histórico: só as linhas do usuário, da mais nova para a mais antiga, com limite.
    async listByUser(userId, limit = 50) {
      return rows
        .filter((r) => r.user_id === userId)
        .sort((a, b) => b.id - a.id)
        .slice(0, limit);
    },
    // Mesma regra do repositório real: só altera quem ainda está PENDING
    // Mesma regra do banco real: só muda se a linha ainda estiver PENDING (status final nunca é sobrescrito).
    async updateStatusByReference(reference, status) {
      const row = rows.find((r) => r.reference === reference);
      if (!row || row.status !== "PENDING") return undefined;
      row.status = status;
      row.updated_at = new Date();
      return row;
    },
  };

  // fakeUserRepository: substitui userRepository.js (tabela users).
  const fakeUserRepository = {
    // Imita o INSERT de usuário e a regra UNIQUE do e-mail (erro 23505 se já existir).
    async createUser({ name, email, passwordHash }) {
      if (users.some((u) => u.email === email)) {
        const error = new Error("duplicate key");
        error.code = "23505"; // mesmo código que o PostgreSQL usa para violação de UNIQUE
        throw error;
      }
      const user = {
        id: users.length + 1,
        name,
        email,
        password_hash: passwordHash,
        created_at: new Date(),
      };
      users.push(user);
      return user;
    },
    // Imita o SELECT do usuário pelo e-mail.
    async findByEmail(email) {
      return users.find((u) => u.email === email);
    },
  };

  // fakeSessionRepository: substitui sessionRepository.js. Usa um Map: token_hash -> { userId, expiresAt }.
  const fakeSessionRepository = {
    // Imita o INSERT da sessão.
    async createSession({ tokenHash, userId, expiresAt }) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    // Imita o JOIN: devolve o usuário só se a sessão existir e ainda não tiver vencido.
    async findUserByTokenHash(tokenHash) {
      const session = sessions.get(tokenHash);
      if (!session || session.expiresAt <= new Date()) return undefined;
      const user = users.find((u) => u.id === session.userId);
      return user && { id: user.id, name: user.name, email: user.email };
    },
    // Imita o logout: apaga a sessão.
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    // Limpeza de sessões vencidas: nos testes não precisa fazer nada.
    async deleteExpired() {},
  };

  // Caminho da pasta src do projeto (para o inject saber qual arquivo substituir).
  const src = path.join(__dirname, "..", "..", "src");
  // inject: pega o caminho de um arquivo do app e escreve no require.cache um módulo "pronto" (loaded: true)
  // com o objeto falso como exports. Daí em diante, require() desse arquivo devolve o falso.
  const inject = (relativePath, exportsObject) => {
    const file = require.resolve(path.join(src, relativePath));
    require.cache[file] = {
      id: file,
      filename: file,
      loaded: true,
      exports: exportsObject,
    };
  };
  // Troca os 4 módulos de banco pelos falsos (rodando isso antes de carregar o app).
  inject("config/db.js", fakeDb);
  inject("repositories/transactionRepository.js", fakeRepository);
  inject("repositories/userRepository.js", fakeUserRepository);
  inject("repositories/sessionRepository.js", fakeSessionRepository);

  return { rows, users, sessions, db };
}

// Dados válidos para criar um pagamento
// validCheckout: dados de compra válidos, reaproveitados nos testes (CPF de teste válido).
// Nome e e-mail NÃO fazem parte: vêm da conta logada (o comprador precisa estar logado).
const validCheckout = () => ({
  productId: "ebook-fullstack",
  customerDocument: "529.982.247-25",
});

// Extrai "sid=valor" do cabeçalho Set-Cookie de uma resposta (para reenviar como Cookie)
// sessionCookie: lê o cabeçalho Set-Cookie da resposta e extrai "sid=valor",
// que é o que o navegador reenviaria. Devolve null se não houver cookie.
function sessionCookie(response) {
  const raw = response.headers.getSetCookie().find((c) => c.startsWith("sid="));
  return raw ? raw.split(";")[0] : null;
}

module.exports = { setupEnv, installFakes, validCheckout, sessionCookie };
