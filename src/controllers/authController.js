const authService = require("../services/authService");
const { setSessionCookie, clearSessionCookie } = require("../middlewares/session");

async function startSession(res, user, status) {
  const { token, maxAgeMs } = await authService.createSession(user.id);
  setSessionCookie(res, token, maxAgeMs);
  res.status(status).json({ success: true, data: { user } });
}

async function register(req, res) {
  const user = await authService.register(req.validatedBody);
  await startSession(res, user, 201);
}

async function login(req, res) {
  const user = await authService.login(req.validatedBody);
  await startSession(res, user, 200);
}

async function logout(req, res) {
  await authService.destroySession(req.sessionToken);
  clearSessionCookie(res);
  res.json({ success: true });
}

function me(req, res) {
  res.json({ success: true, data: { user: req.user } });
}

module.exports = { register, login, logout, me };
