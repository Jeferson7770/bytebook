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

function installFakes() {
  const rows = [];
  const users = [];
  const sessions = new Map();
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
    async listByUser(userId, limit = 50) {
      return rows
        .filter((r) => r.user_id === userId)
        .sort((a, b) => b.id - a.id)
        .slice(0, limit);
    },
    async updateStatusByReference(reference, status) {
      const row = rows.find((r) => r.reference === reference);
      if (!row || row.status !== "PENDING") return undefined;
      row.status = status;
      row.updated_at = new Date();
      return row;
    },
  };

  const fakeUserRepository = {
    async createUser({ name, email, passwordHash }) {
      if (users.some((u) => u.email === email)) {
        const error = new Error("duplicate key");
        error.code = "23505";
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
    async findByEmail(email) {
      return users.find((u) => u.email === email);
    },
  };

  const fakeSessionRepository = {
    async createSession({ tokenHash, userId, expiresAt }) {
      sessions.set(tokenHash, { userId, expiresAt });
    },
    async findUserByTokenHash(tokenHash) {
      const session = sessions.get(tokenHash);
      if (!session || session.expiresAt <= new Date()) return undefined;
      const user = users.find((u) => u.id === session.userId);
      return user && { id: user.id, name: user.name, email: user.email };
    },
    async deleteSession(tokenHash) {
      sessions.delete(tokenHash);
    },
    async deleteExpired() {},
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
  inject("repositories/userRepository.js", fakeUserRepository);
  inject("repositories/sessionRepository.js", fakeSessionRepository);

  return { rows, users, sessions, db };
}

const validCheckout = () => ({
  productId: "ebook-fullstack",
  customerDocument: "529.982.247-25",
});

function sessionCookie(response) {
  const raw = response.headers.getSetCookie().find((c) => c.startsWith("sid="));
  return raw ? raw.split(";")[0] : null;
}

module.exports = { setupEnv, installFakes, validCheckout, sessionCookie };
