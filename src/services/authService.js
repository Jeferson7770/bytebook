// =====================================================================
// ARQUIVO: src/services/authService.js
// O QUE É: as regras de cadastro, login e sessão (camada de serviço).
// O QUE FAZ: cria usuários, confere senha, cria/lê/apaga sessões.
// QUEM USA: authController.js (rotas de login/cadastro/logout) e
//           middlewares/session.js (para descobrir quem está logado).
// CONCEITOS:
//  - Autenticação = provar quem você é (login com e-mail e senha).
//  - Sessão = o servidor "lembra" de você nas próximas visitas, usando
//    um cookie com um token aleatório (como uma pulseira de festa).
// =====================================================================

const crypto = require("crypto");
// Repositories: só eles escrevem SQL.
const userRepository = require("../repositories/userRepository");
const sessionRepository = require("../repositories/sessionRepository");
// Funções de hash de senha (scrypt).
const { hashPassword, verifyPassword } = require("../utils/password");
const AppError = require("../utils/AppError");

// A sessão dura 7 dias. Em milissegundos: dias * horas * minutos * segundos * 1000.
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

// O cookie leva o token; o banco guarda só o hash (vazar o banco não vaza sessões)
// SHA-256 transforma o token em uma "impressão digital" irreversível de 64 letras/números.
const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

// Só devolve ao navegador id, nome e e-mail. Nunca o hash da senha.
const toPublicUser = (user) => ({ id: user.id, name: user.name, email: user.email });

// Hash "de mentira" usado quando o e-mail não existe, para o login levar o mesmo
// tempo nos dois casos (não revela quais e-mails estão cadastrados pelo tempo de resposta)
// "||=" calcula só na primeira vez e reaproveita depois.
let dummyHashPromise;
const getDummyHash = () => (dummyHashPromise ||= hashPassword("senha-inexistente"));

// CADASTRO
// ENTRADA: nome, e-mail e senha já validados. SAÍDA: usuário público.
async function register({ name, email, password }) {
  // 1) Transforma a senha em hash (nunca guardamos a senha em si).
  const passwordHash = await hashPassword(password);
  try {
    // 2) Insere no banco.
    const user = await userRepository.createUser({ name, email, passwordHash });
    return toPublicUser(user);
  } catch (error) {
    // 23505 = código do PostgreSQL para "valor único repetido": o e-mail já existe.
    if (error && error.code === "23505") {
      throw new AppError("Este e-mail já está cadastrado.", 409, "EMAIL_IN_USE");
    }
    throw error;
  }
}

// LOGIN
// ENTRADA: e-mail e senha. SAÍDA: usuário público (ou erro 401).
async function login({ email, password }) {
  // 1) Busca o usuário pelo e-mail (pode não existir).
  const user = await userRepository.findByEmail(email);
  // 2) Confere a senha SEMPRE (mesmo sem usuário, usando o hash de mentira),
  //    para o tempo de resposta ser igual nos dois casos.
  const valid = await verifyPassword(
    password,
    user ? user.password_hash : await getDummyHash(),
  );

  // Mesma mensagem para e-mail inexistente e senha errada
  // (assim ninguém descobre quais e-mails têm conta).
  if (!user || !valid) {
    throw new AppError("E-mail ou senha inválidos.", 401, "INVALID_CREDENTIALS");
  }
  return toPublicUser(user);
}

// CRIAR SESSÃO (depois de login ou cadastro)
// SAÍDA: o token (vai no cookie) e quanto tempo ele dura.
async function createSession(userId) {
  // Token aleatório de 32 bytes (256 bits): impossível de adivinhar.
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  // No banco vai só o HASH do token, nunca o token puro.
  await sessionRepository.createSession({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
  });
  // De vez em quando, limpa sessões vencidas (sem atrasar o login)
  // (5% das vezes; o .catch ignora erro da limpeza para não atrapalhar o login)
  if (Math.random() < 0.05) sessionRepository.deleteExpired().catch(() => {});
  return { token, maxAgeMs: SESSION_MS };
}

// DESCOBRIR QUEM É O USUÁRIO a partir do token do cookie.
// SAÍDA: usuário público, ou null se o token não existe/venceu.
async function getUserByToken(token) {
  if (!token) return null;
  const user = await sessionRepository.findUserByTokenHash(hashToken(token));
  return user ? toPublicUser(user) : null;
}

// LOGOUT: apaga a sessão no banco (por isso o logout "de verdade" funciona).
async function destroySession(token) {
  if (token) await sessionRepository.deleteSession(hashToken(token));
}

module.exports = { register, login, createSession, getUserByToken, destroySession };
