// =====================================================================
// ARQUIVO: src/app.js
// O QUE É: o "ponto de entrada" do servidor. É o primeiro arquivo que roda
//          quando você executa `node src/app.js` (ou `npm start`).
// O QUE FAZ: monta o servidor Express, liga as proteções de segurança,
//            registra as rotas e abre a porta (3000) para receber visitas.
// ANALOGIA: é a "recepção" do prédio: define as regras de entrada
//           (segurança), indica para onde cada visitante vai (rotas) e
//           abre as portas.
// =====================================================================

// Express: biblioteca que cria o servidor web e as rotas.
const express = require("express");
// Helmet: adiciona cabeçalhos de segurança nas respostas (protege contra XSS etc.).
const helmet = require("helmet");
// path: ferramenta do Node para montar caminhos de pastas sem erro.
const path = require("path");
// env: nossas configurações (porta, banco, token do gateway) vindas do .env.
const env = require("./config/env");
// pool = conexões com o banco; initDatabase = cria as tabelas; closePool = fecha as conexões.
const { pool, initDatabase, closePool } = require("./config/db");
// Grupos de rotas: pagamentos/páginas e autenticação (login/cadastro).
const paymentRoutes = require("./routes/paymentRoutes");
const authRoutes = require("./routes/authRoutes");
// attachUser: descobre quem está logado a cada requisição (lendo o cookie).
const { attachUser } = require("./middlewares/session");
// Tratadores de "rota não encontrada" (404) e de erros em geral.
const { notFoundHandler, errorHandler } = require("./middlewares/errorHandler");

// Cria a aplicação Express. Tudo o que o site faz é pendurado nesta variável.
const app = express();

// Nome da loja exibido nas páginas (troque aqui para renomear em todo o site)
// app.locals = variáveis que ficam disponíveis em TODAS as páginas EJS.
app.locals.storeName = "Bytebook";

// Atrás de proxy HTTPS (Render, etc.) o Express precisa confiar no cabeçalho do proxy
// para enxergar o IP real (rate limit) e marcar o cookie de sessão como "secure".
// (Só ligamos em produção: em desenvolvimento não há proxy.)
if (env.nodeEnv === "production") app.set("trust proxy", 1);

// Configura o motor de views EJS
// "view engine": diz ao Express que as páginas são arquivos .ejs (HTML com variáveis).
app.set("view engine", "ejs");
// "views": a pasta onde ficam essas páginas (src/views).
app.set("views", path.join(__dirname, "views"));

// Cabeçalhos de segurança (inclui CSP: por isso o front não usa scripts inline).
// "upgrade-insecure-requests" é desligado para a app funcionar em HTTP puro (dev/VPS sem TLS).
// CSP = lista do que o navegador pode carregar; bloqueia scripts injetados por atacantes.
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
// express.json lê JSON enviado pelo navegador; 10kb evita requisições gigantes.
app.use(express.json({ limit: "10kb" }));
// Mesma ideia para formulários HTML tradicionais.
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
// Serve os arquivos da pasta public/ (CSS e JS do navegador) direto, sem passar pelas rotas.
app.use(express.static(path.join(__dirname, "../public")));

// Healthcheck (usado pelo Docker e por monitoramento)
// Responde "ok" só se o banco também estiver respondendo (SELECT 1 é um "oi" ao banco).
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok" });
  } catch (error) {
    // 503 = serviço indisponível (o banco caiu)
    res.status(503).json({ status: "database_unavailable" });
  }
});

// Identifica o usuário logado (cookie de sessão) antes das rotas
// Assim, toda rota abaixo já sabe se há alguém logado (req.user).
app.use(attachUser);

// Configuração das rotas
// Tudo que começa com /api/auth vai para o arquivo de autenticação.
app.use("/api/auth", authRoutes);
// O resto (páginas e API de pagamentos) vai para o arquivo de pagamentos.
app.use("/", paymentRoutes);

// 404 e tratamento central de erros (sempre por último)
// Ordem importa: se nenhuma rota respondeu, cai no 404; erros caem no errorHandler.
app.use(notFoundHandler);
app.use(errorHandler);

// Inicializa o banco de dados e abre a porta do servidor
async function startServer() {
  try {
    // 1) Garante que as tabelas existem (cria se faltar).
    await initDatabase();
    console.log("✅ Tabela de banco de dados verificada/criada com sucesso!");

    // 2) Abre a porta e começa a atender visitas.
    const server = app.listen(env.port, () => {
      console.log(
        `🚀 Servidor rodando no ambiente [${env.nodeEnv}] na porta ${env.port}`,
      );
    });

    // Encerramento limpo (docker stop envia SIGTERM)
    // Para de aceitar visitas, fecha o banco e só então sai (sem cortar ninguém no meio).
    const shutdown = () => {
      server.close(async () => {
        await closePool();
        process.exit(0);
      });
    };
    process.on("SIGTERM", shutdown);
    process.on("SIGINT", shutdown);
  } catch (error) {
    // Se o banco não responder na partida, o app avisa e sai (falha rápida).
    console.error("❌ Falha ao iniciar aplicação:", error.message);
    process.exit(1);
  }
}

// Só sobe o servidor quando executado diretamente (node src/app.js).
// Assim os testes podem importar o app sem abrir porta.
if (require.main === module) {
  startServer();
}

// Exporta o app para os testes usarem.
module.exports = app;
