const crypto = require("crypto");
const userRepository = require("../repositories/userRepository");
const sessionRepository = require("../repositories/sessionRepository");
const { hashPassword, verifyPassword } = require("../utils/password");
const AppError = require("../utils/AppError");

const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;

const hashToken = (token) =>
  crypto.createHash("sha256").update(token).digest("hex");

const toPublicUser = (user) => ({ id: user.id, name: user.name, email: user.email });

let dummyHashPromise;
const getDummyHash = () => (dummyHashPromise ||= hashPassword("senha-inexistente"));

async function register({ name, email, password }) {
  const passwordHash = await hashPassword(password);
  try {
    const user = await userRepository.createUser({ name, email, passwordHash });
    return toPublicUser(user);
  } catch (error) {
    if (error && error.code === "23505") {
      throw new AppError("Este e-mail já está cadastrado.", 409, "EMAIL_IN_USE");
    }
    throw error;
  }
}

async function login({ email, password }) {
  const user = await userRepository.findByEmail(email);
  const valid = await verifyPassword(
    password,
    user ? user.password_hash : await getDummyHash(),
  );

  if (!user || !valid) {
    throw new AppError("E-mail ou senha inválidos.", 401, "INVALID_CREDENTIALS");
  }
  return toPublicUser(user);
}

async function createSession(userId) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MS);
  await sessionRepository.createSession({
    tokenHash: hashToken(token),
    userId,
    expiresAt,
  });
  if (Math.random() < 0.05) sessionRepository.deleteExpired().catch(() => {});
  return { token, maxAgeMs: SESSION_MS };
}

async function getUserByToken(token) {
  if (!token) return null;
  const user = await sessionRepository.findUserByTokenHash(hashToken(token));
  return user ? toPublicUser(user) : null;
}

async function destroySession(token) {
  if (token) await sessionRepository.deleteSession(hashToken(token));
}

module.exports = { register, login, createSession, getUserByToken, destroySession };
