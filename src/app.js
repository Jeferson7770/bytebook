const express = require("express");
const helmet = require("helmet");
const path = require("path");
const env = require("./config/env");
const { pool, initDatabase, closePool } = require("./config/db");
const paymentRoutes = require("./routes/paymentRoutes");
const authRoutes = require("./routes/authRoutes");
const { attachUser } = require("./middlewares/session");
const { notFoundHandler, errorHandler } = require("./middlewares/errorHandler");

const app = express();

app.locals.storeName = "Bytebook";

if (env.nodeEnv === "production") app.set("trust proxy", 1);

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        "upgrade-insecure-requests": null,
      },
    },
  }),
);

app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(express.static(path.join(__dirname, "../public")));

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    res.status(503).json({ status: "database_unavailable" });
  }
});

app.use(attachUser);

app.use("/api/auth", authRoutes);
app.use("/", paymentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

async function startServer() {
  try {
    await initDatabase();
    console.log("✅ Tabela de banco de dados verificada/criada com sucesso!");

    const server = app.listen(env.port, () => {
      console.log(
        `🚀 Servidor rodando no ambiente [${env.nodeEnv}] na porta ${env.port}`,
      );
    });

    const shutdown = () => {
      server.close(async () => {
        await closePool();
        process.exit(0);
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  } catch (error) {
    console.error("❌ Falha ao iniciar aplicação:", error.message);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
