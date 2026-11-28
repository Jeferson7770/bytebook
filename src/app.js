const express = require("express");
const helmet = require("helmet");
const path = require("path");
const env = require("./config/env");
const { pool, initDatabase, closePool } = require("./config/db");
const paymentRoutes = require("./routes/paymentRoutes");
const { notFoundHandler, errorHandler } = require("./middlewares/errorHandler");

const app = express();

// Nome da loja exibido nas páginas (troque aqui para renomear em todo o site)
app.locals.storeName = "Bytebook";

// Configura o motor de views EJS
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// Cabeçalhos de segurança (inclui CSP: por isso o front não usa scripts inline).
// "upgrade-insecure-requests" é desligado para a app funcionar em HTTP puro (dev/VPS sem TLS).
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

// Limite de tamanho do corpo: ninguém precisa enviar mais que isso num checkout
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(express.static(path.join(__dirname, "../public")));

// Healthcheck (usado pelo Docker e por monitoramento)
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    res.status(503).json({ status: "database_unavailable" });
  }
});

// Configuração das rotas
app.use("/", paymentRoutes);

// 404 e tratamento central de erros (sempre por último)
app.use(notFoundHandler);
app.use(errorHandler);

// Inicializa o banco de dados e abre a porta do servidor
async function startServer() {
  try {
    await initDatabase();
    console.log("✅ Tabela de banco de dados verificada/criada com sucesso!");

    const server = app.listen(env.port, () => {
      console.log(
        `🚀 Servidor rodando no ambiente [${env.nodeEnv}] na porta ${env.port}`,
      );
    });

    // Encerramento limpo (docker stop envia SIGTERM)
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

// Só sobe o servidor quando executado diretamente (node src/app.js).
// Assim os testes podem importar o app sem abrir porta.
if (require.main === module) {
  startServer();
}

module.exports = app;
