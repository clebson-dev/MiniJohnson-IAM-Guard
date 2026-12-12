import crypto from 'node:crypto';
import argon2 from 'argon2';
import { authenticator } from 'otplib';
import { config } from './config.js';
import { one, query } from './db.js';
import { httpError, randomToken, sha256 } from './utils.js';

export const SESSION_COOKIE = 'mj_sid';
export const CHALLENGE_COOKIE = 'mj_mfa';

const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateTotpSecret() {
  return authenticator.generateSecret();
}

export function generateRecoveryCodes(count = 8) {
  const codes = [];
  for (let index = 0; index < count; index += 1) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % RECOVERY_ALPHABET.length];
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(value) {
  return String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashRecoveryCode(value) {
  return sha256(normalizeRecoveryCode(value));
}

export function normalizeEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

export async function hashPassword(password) {
  return argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
}

export async function verifyPassword(hash, password) {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

const KEY = config.totpEncryptionKey;

export function encryptTotpSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptTotpSecret(value) {
  if (!value) return null;
  const [version, ivPart, tagPart, dataPart] = String(value).split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      KEY,
      Buffer.from(ivPart, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export function verifyTotp(code, secret) {
  const token = String(code ?? '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(token) || !secret) return false;
  try {
    return authenticator.verify({ token, secret, window: 1 });
  } catch {
    return false;
  }
}

export function totpProvisioningUri(email, secret) {
  return authenticator.keyuri(email, config.totpIssuer, secret);
}

export async function createSession(user, request) {
  const token = randomToken(32);
  const tokenHash = sha256(token);
  const expiresAt = new Date(Date.now() + config.sessionHours * 3_600_000);

  await query(
    `INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5)`,
    [
      tokenHash,
      user.id,
      expiresAt,
      request.ip ?? null,
      String(request.headers['user-agent'] ?? '').slice(0, 300),
    ],
  );

  return { token, expiresAt };
}

/**
 * Cria um desafio curto (senha validada, aguardando segundo fator ou
 * confirmação de enrolment). O token vai em cookie HttpOnly; o banco
 * armazena apenas o hash.
 */
export async function createChallenge(user, purpose, request) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + config.mfaChallengeMinutes * 60_000);

  await query('DELETE FROM auth_challenges WHERE expires_at < now()');
  await query(
    `INSERT INTO auth_challenges (token_hash, user_id, purpose, ip, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      sha256(token),
      user.id,
      purpose,
      request.ip ?? null,
      String(request.headers['user-agent'] ?? '').slice(0, 300),
      expiresAt,
    ],
  );

  return { token, expiresAt };
}

export async function resolveChallenge(token) {
  if (!token) return null;
  const row = await one(
    `SELECT c.token_hash, c.purpose, c.attempts, c.expires_at,
            u.id, u.name, u.email, u.role, u.title,
            u.totp_secret, u.totp_pending_secret, u.totp_enabled,
            u.recovery_codes, u.disabled
       FROM auth_challenges c
       JOIN users u ON u.id = c.user_id
      WHERE c.token_hash = $1`,
    [sha256(token)],
  );

  if (!row || row.disabled) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}

export async function registerChallengeAttempt(token) {
  if (!token) return null;
  const row = await one(
    'UPDATE auth_challenges SET attempts = attempts + 1 WHERE token_hash = $1 RETURNING attempts',
    [sha256(token)],
  );
  return row?.attempts ?? null;
}

export async function deleteChallenge(token) {
  if (!token) return;
  await query('DELETE FROM auth_challenges WHERE token_hash = $1', [sha256(token)]);
}

/**
 * Gera um link de enrolment/recuperação de autenticador. O token em claro é
 * retornado uma única vez; o banco guarda apenas o hash. Links anteriores não
 * usados do mesmo usuário são invalidados.
 */
export async function createEnrollmentToken(
  userId,
  createdBy,
  request,
  ttlMinutes = config.enrollmentLinkMinutes,
) {
  const token = randomToken(32);
  const minutes = Math.max(5, Math.min(60, Number(ttlMinutes) || config.enrollmentLinkMinutes));
  const expiresAt = new Date(Date.now() + minutes * 60_000);

  await query('DELETE FROM enrollment_tokens WHERE expires_at < now()');
  await query('UPDATE enrollment_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL', [
    userId,
  ]);
  await query(
    `INSERT INTO enrollment_tokens (token_hash, user_id, created_by, expires_at, ip, user_agent)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      sha256(token),
      userId,
      createdBy ?? null,
      expiresAt,
      request.ip ?? null,
      String(request.headers['user-agent'] ?? '').slice(0, 300),
    ],
  );

  return { token, expiresAt };
}

export async function resolveEnrollmentToken(token) {
  if (!token) return null;
  const row = await one(
    `SELECT e.token_hash, e.attempts, e.expires_at, e.used_at, e.password_verified_at,
            u.id, u.name, u.email, u.password_hash, u.role, u.title,
            u.totp_pending_secret, u.totp_pending_created_at,
            u.totp_enabled, u.disabled
       FROM enrollment_tokens e
       JOIN users u ON u.id = e.user_id
      WHERE e.token_hash = $1`,
    [sha256(token)],
  );

  if (!row || row.disabled || row.used_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}

export async function markEnrollmentPasswordVerified(token) {
  if (!token) return;
  await query(
    `UPDATE enrollment_tokens
        SET password_verified_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`,
    [sha256(token)],
  );
}

export async function registerEnrollmentTokenAttempt(token) {
  if (!token) return null;
  const row = await one(
    'UPDATE enrollment_tokens SET attempts = attempts + 1 WHERE token_hash = $1 RETURNING attempts',
    [sha256(token)],
  );
  return row?.attempts ?? null;
}

export async function invalidateEnrollmentToken(token) {
  if (!token) return;
  await query('UPDATE enrollment_tokens SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL', [
    sha256(token),
  ]);
}

export async function consumeEnrollmentToken(token) {
  if (!token) return null;
  const row = await one(
    `UPDATE enrollment_tokens
        SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
      RETURNING user_id`,
    [sha256(token)],
  );
  return row?.user_id ?? null;
}

export async function revokeUserSessions(userId) {
  if (!userId) return;
  await query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [
    userId,
  ]);
}

export function setChallengeCookie(reply, token, expiresAt) {
  reply.setCookie(CHALLENGE_COOKIE, token, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    expires: expiresAt,
  });
}

export function clearChallengeCookie(reply) {
  reply.clearCookie(CHALLENGE_COOKIE, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
  });
}

export function setSessionCookie(reply, token, expiresAt) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply) {
  reply.clearCookie(SESSION_COOKIE, {
    path: '/',
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
  });
}

export async function destroySession(token) {
  if (!token) return;
  await query('UPDATE sessions SET revoked_at = now() WHERE token_hash = $1', [sha256(token)]);
}

export async function resolveSession(token) {
  if (!token) return null;
  const row = await one(
    `SELECT s.token_hash, s.expires_at, s.revoked_at,
            u.id, u.name, u.email, u.role, u.title, u.totp_enabled, u.disabled
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1`,
    [sha256(token)],
  );

  if (!row || row.revoked_at || row.disabled) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    title: row.title,
    totpEnabled: row.totp_enabled,
  };
}

export async function authenticate(request) {
  const token = request.cookies?.[SESSION_COOKIE];
  const user = await resolveSession(token);
  if (!user) {
    throw httpError(401, 'Sessão expirada. Faça login novamente.', 'UNAUTHENTICATED');
  }
  request.user = user;
  request.sessionToken = token;
}

export function requireRole(...roles) {
  return async (request) => {
    if (!request.user) {
      throw httpError(401, 'Autenticação obrigatória.', 'UNAUTHENTICATED');
    }
    if (!roles.includes(request.user.role)) {
      throw httpError(403, 'Seu perfil não tem permissão para esta operação.', 'FORBIDDEN');
    }
  };
}

export function canApproveRequests(user) {
  return ['ADMIN', 'APPROVER', 'CISO'].includes(user.role);
}

/**
 * Proteção CSRF complementar ao SameSite=Lax: valida a origem de mutações
 * quando o navegador envia o header Origin.
 */
export function assertSameOrigin(request) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return;
  const origin = request.headers.origin;
  if (!origin) {
    // Requisições server-side (smoke tests, curl) podem não enviar Origin.
    return;
  }
  const allowed = new Set();
  if (config.appOrigin) allowed.add(new URL(config.appOrigin).origin);
  allowed.add(`${request.protocol}://${request.headers.host}`);
  if (!allowed.has(origin)) {
    throw httpError(403, 'Origem da requisição não permitida.', 'CSRF_ORIGIN');
  }
}

export async function pruneSessions() {
  await query('DELETE FROM sessions WHERE expires_at < now() - interval \'7 days\'');
  await query('DELETE FROM auth_challenges WHERE expires_at < now()');
  await query('DELETE FROM enrollment_tokens WHERE expires_at < now() - interval \'7 days\'');
}
