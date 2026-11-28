require("dotenv").config();

const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || "development",
  databaseUrl: process.env.DATABASE_URL,
  gateway: {
    baseUrl:
      process.env.JUNTOSEFAZ_BASE_URL ||
      "https://www.juntosefaz.com.br/gateway/api/v1",
    apiKey: process.env.JUNTOSEFAZ_API_KEY || "",
    sandboxMock: process.env.JUNTOSEFAZ_SANDBOX_MOCK === "true",
  },
};

// Falha rápido na inicialização, em vez de quebrar só na primeira compra
if (!env.databaseUrl) {
  throw new Error("Variável DATABASE_URL não configurada no ambiente.");
}

if (!env.gateway.sandboxMock && !env.gateway.apiKey) {
  throw new Error(
    "JUNTOSEFAZ_API_KEY não configurada. Informe o token de staging ou use JUNTOSEFAZ_SANDBOX_MOCK=true.",
  );
}

module.exports = env;
