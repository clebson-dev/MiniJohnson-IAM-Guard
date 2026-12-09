import crypto from 'node:crypto';
import argon2 from 'argon2';
import { authenticator } from 'otplib';
import { config } from './config.js';
import { one, query } from './db.js';
import { httpError, randomToken, sha256 } from './utils.js';

export const SESSION_COOKIE = 'mj_sid';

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
}
