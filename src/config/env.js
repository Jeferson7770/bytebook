// CONFIGURAÇÃO A PARTIR DAS VARIÁVEIS DE AMBIENTE
// O que é: lê as configurações do arquivo .env (porta, banco, token do gateway...)
// e as entrega organizadas em um único objeto "env". Segredos ficam no .env, fora
// do código e fora do Git.
// Quem usa: praticamente todo o src/ (db, gateway, session, services).

// dotenv lê o arquivo .env e coloca os valores em process.env.
require("dotenv").config();

const env = {
  // Porta do servidor (padrão 3000 se não for informada).
  port: Number(process.env.PORT) || 3000,
  // "development" ou "production". Em produção, o cookie fica Secure e a
  // simulação de aprovação é desligada.
  nodeEnv: process.env.NODE_ENV || "development",
  // Endereço de conexão com o PostgreSQL.
  databaseUrl: process.env.DATABASE_URL,
  gateway: {
    // Endereço base da API do gateway (staging).
    baseUrl:
      process.env.JUNTOSEFAZ_BASE_URL ||
      "https://www.juntosefaz.com.br/gateway/api/v1",
    // Token secreto do gateway. Existe só no servidor, nunca vai para o navegador.
    apiKey: process.env.JUNTOSEFAZ_API_KEY || "",
    // true = gateway simulado localmente (sem chamadas externas).
    // Só é true se o texto for exatamente "true".
    sandboxMock: process.env.JUNTOSEFAZ_SANDBOX_MOCK === "true",
  },
};

// Falha rápido na inicialização, em vez de quebrar só na primeira compra
// Sem banco configurado, o app nem sobe e explica o motivo.
if (!env.databaseUrl) {
  throw new Error("Variável DATABASE_URL não configurada no ambiente.");
}

// Sem token do gateway e sem o modo mock, também não faz sentido subir.
if (!env.gateway.sandboxMock && !env.gateway.apiKey) {
  throw new Error(
    "JUNTOSEFAZ_API_KEY não configurada. Informe o token de staging ou use JUNTOSEFAZ_SANDBOX_MOCK=true.",
  );
}

module.exports = env;
