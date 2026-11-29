// CONTROLLER DE AUTENTICAÇÃO
// O que é: o "atendente" das rotas /api/auth/*. Recebe a requisição já validada,
// chama o authService (onde ficam as regras) e monta a resposta HTTP em JSON.
// Quem usa: src/routes/authRoutes.js.
// Não tem try/catch de propósito: no Express 5, se algo der erro dentro de uma
// função async, o erro vai sozinho para o errorHandler.
const authService = require("../services/authService");
const { setSessionCookie, clearSessionCookie } = require("../middlewares/session");

// Função auxiliar usada no cadastro e no login: abre a sessão do usuário.
// 1) cria a sessão no banco (o service devolve o token e a validade);
// 2) coloca o token no cookie "sid" do navegador;
// 3) responde com o usuário (nunca devolvemos a senha nem o hash).
// "status" é 201 (criado) no cadastro e 200 (ok) no login.
async function startSession(res, user, status) {
  const { token, maxAgeMs } = await authService.createSession(user.id);
  setSessionCookie(res, token, maxAgeMs);
  res.status(status).json({ success: true, data: { user } });
}

// POST /api/auth/register — cria a conta e já deixa o usuário logado.
// req.validatedBody foi preenchido antes pelo middleware validateRegister.
async function register(req, res) {
  const user = await authService.register(req.validatedBody);
  await startSession(res, user, 201);
}

// POST /api/auth/login — confere e-mail e senha; se estiver certo, abre a sessão.
// Se estiver errado, o service lança erro 401 e o errorHandler responde.
async function login(req, res) {
  const user = await authService.login(req.validatedBody);
  await startSession(res, user, 200);
}

// POST /api/auth/logout — apaga a sessão no banco e limpa o cookie.
// Por apagar no banco, o cookie antigo deixa de funcionar de verdade.
async function logout(req, res) {
  await authService.destroySession(req.sessionToken);
  clearSessionCookie(res);
  res.json({ success: true });
}

// GET /api/auth/me — devolve quem está logado.
// O middleware requireAuth já garantiu que req.user existe (senão deu 401).
function me(req, res) {
  res.json({ success: true, data: { user: req.user } });
}

module.exports = { register, login, logout, me };
