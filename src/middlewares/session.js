const authService = require("../services/authService");
const AppError = require("../utils/AppError");
const env = require("../config/env");

const COOKIE_NAME = "sid";

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: "lax",
  secure: env.nodeEnv === "production",
  path: "/",
});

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
        return null;
      }
    }
  }
  return null;
}

async function attachUser(req, res, next) {
  req.user = null;
  res.locals.user = null;

  const token = readCookie(req, COOKIE_NAME);
  if (token) {
    req.sessionToken = token;
    req.user = await authService.getUserByToken(token);
    res.locals.user = req.user;
  }
  next();
}

function requireAuth(req, res, next) {
  if (!req.user) {
    throw new AppError("Faça login para continuar.", 401, "UNAUTHENTICATED");
  }
  next();
}

function requireAuthPage(nextPath) {
  return (req, res, next) => {
    if (!req.user) return res.redirect(`/entrar?next=${nextPath}`);
    next();
  };
}

function setSessionCookie(res, token, maxAgeMs) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: maxAgeMs });
}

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
