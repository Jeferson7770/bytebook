// MIDDLEWARES DE SESSÃO (quem está logado?)
// O que é: funções que rodam no meio do caminho da requisição para descobrir se
// há um usuário logado (lendo o cookie "sid") e para proteger rotas que exigem login.
// Quem usa: src/app.js (attachUser, em toda requisição), routes (requireAuth e
// requireAuthPage) e authController (funções do cookie).
const authService = require("../services/authService");
const AppError = require("../utils/AppError");
const env = require("../config/env");

// Nome do cookie que guarda o token de sessão no navegador.
const COOKIE_NAME = "sid";

// Opções do cookie de sessão: não acessível por JavaScript (HttpOnly), não enviado em
// requisições entre sites (SameSite=Lax, o que também barra CSRF) e só por HTTPS em produção.
// Resumo das travas:
//   httpOnly: JavaScript do navegador não consegue ler (protege contra XSS);
//   sameSite "lax": o navegador não manda o cookie em requisições vindas de outros sites;
//   secure: em produção, o cookie só trafega por HTTPS.
const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: env.nodeEnv === "production",
  path: "/",
});

// Lê o valor de um cookie pelo nome, direto do cabeçalho "Cookie".
// O cabeçalho vem assim: "a=1; sid=abc; b=2". Separamos por ";" e procuramos "sid".
// Devolve o valor ou null (se não existe ou está mal formatado).
function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      try {
        return decodeURIComponent(part.slice(index + 1).trim());
      } catch {
        // Valor com codificação inválida: tratamos como se não houvesse cookie.
        return null;
      }
    }
  }
  return null;
}

// Em toda requisição: descobre quem está logado (ou ninguém) e deixa disponível nas views
// Resultado: req.user (usado nos controllers) e res.locals.user (usado nas páginas EJS).
// Cookie falso, adulterado ou expirado simplesmente resulta em "ninguém logado".
async function attachUser(req, res, next) {
  req.user = null;
  res.locals.user = null;

  const token = readCookie(req, COOKIE_NAME);
  if (token) {
    // Guardamos o token para o logout saber qual sessão apagar.
    req.sessionToken = token;
    // O service calcula o hash do token e procura a sessão válida no banco.
    req.user = await authService.getUserByToken(token);
    res.locals.user = req.user;
  }
  next();
}

// Protege rotas de API: sem login, responde 401 (UNAUTHENTICATED).
function requireAuth(req, res, next) {
  if (!req.user) {
    throw new AppError("Faça login para continuar.", 401, "UNAUTHENTICATED");
  }
  next();
}

// Para páginas: em vez de mostrar erro em JSON, manda para a tela de login.
// "nextPath" é para onde o usuário volta depois de entrar (ex.: "/checkout" ou "/pedidos").
// Quem NÃO tem conta é levado a criar uma na tela de login (link "Criar conta").
function requireAuthPage(nextPath) {
  return (req, res, next) => {
    if (!req.user) return res.redirect(`/entrar?next=${nextPath}`);
    next();
  };
}

// Grava o cookie de sessão no navegador, com a validade em milissegundos.
function setSessionCookie(res, token, maxAgeMs) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: maxAgeMs });
}

// Apaga o cookie (logout). Precisa das mesmas opções usadas para criá-lo.
function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

module.exports = {
  attachUser,
  requireAuth,
  requireAuthPage,
  setSessionCookie,
  clearSessionCookie,
  COOKIE_NAME,
};
