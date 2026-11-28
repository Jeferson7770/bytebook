// Utilitários dos testes de API: banco em memória e variáveis de ambiente de teste.
// Os testes não precisam de PostgreSQL nem de rede.
const path = require("node:path");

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
function installFakes() {
  const rows = [];
  const db = { healthy: true };

  const fakeDb = {
    pool: {
      query: async () => {
        if (!db.healthy) throw new Error("banco indisponível");
        return { rows: [{ "?column?": 1 }] };
      },
    },
    initDatabase: async () => {},
    closePool: async () => {},
  };

  const fakeRepository = {
    async createTransaction(data) {
      const now = new Date();
      const row = {
        id: rows.length + 1,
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
    async findByReference(reference) {
      return rows.find((r) => r.reference === reference);
    },
    // Mesma regra do repositório real: só altera quem ainda está PENDING
    async updateStatusByReference(reference, status) {
      const row = rows.find((r) => r.reference === reference);
      if (!row || row.status !== "PENDING") return undefined;
      row.status = status;
      row.updated_at = new Date();
      return row;
    },
  };

  const src = path.join(__dirname, "..", "..", "src");
  const inject = (relativePath, exportsObject) => {
    const file = require.resolve(path.join(src, relativePath));
    require.cache[file] = {
      id: file,
      filename: file,
      loaded: true,
      exports: exportsObject,
    };
  };
  inject("config/db.js", fakeDb);
  inject("repositories/transactionRepository.js", fakeRepository);

  return { rows, db };
}

// Dados válidos para criar um pagamento
const validCheckout = () => ({
  productId: "ebook-fullstack",
  customerName: "Maria Silva",
  customerEmail: "maria@email.com",
  customerDocument: "529.982.247-25",
});

module.exports = { setupEnv, installFakes, validCheckout };
