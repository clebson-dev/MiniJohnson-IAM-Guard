import crypto from 'node:crypto';
import { z } from 'zod';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { one, query } from '../db.js';
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  decryptTotpSecret,
  destroySession,
  normalizeEmail,
  resolveSession,
  setSessionCookie,
  totpProvisioningUri,
  verifyPassword,
  verifyTotp,
} from '../auth.js';
import { appendAudit } from '../audit.js';
import { httpError, mapUser, roleLabel, writerName } from '../utils.js';

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
  token: z.string().regex(/^\d{6}$/),
});

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export default async function authRoutes(app) {
  app.post(
    '/api/auth/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe e-mail, senha e código TOTP de 6 dígitos.', 'INVALID_LOGIN');
      }

      const { email, password, token } = parsed.data;
      const user = await one('SELECT * FROM users WHERE email = $1', [normalizeEmail(email)]);

      const genericError = httpError(
        401,
        'Credenciais inválidas ou código TOTP expirado.',
        'INVALID_CREDENTIALS',
      );

      if (!user || user.disabled || !user.totp_enabled) throw genericError;

      const passwordOk = await verifyPassword(user.password_hash, password);
      if (!passwordOk) throw genericError;

      const secret = decryptTotpSecret(user.totp_secret);
      if (!secret || !verifyTotp(token, secret)) throw genericError;

      const session = await createSession(user, request);
      setSessionCookie(reply, session.token, session.expiresAt);

      await appendAudit({
        eventType: 'AUTH_LOGIN',
        identityLabel: user.name,
        actorId: user.id,
        actorLabel: writerName(user),
        action: 'Login com MFA (TOTP)',
        justification: 'Autenticação local com senha Argon2id e segundo fator TOTP.',
        evidence: `SESSION-${session.token.slice(0, 8)}`,
        payload: { role: user.role, ip: request.ip },
      }).catch((error) => app.log.error({ err: error }, 'falha ao auditar login'));

      return { user: mapUser(user) };
    },
  );

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies?.[SESSION_COOKIE];
    if (token) {
      const session = await resolveSession(token);
      await destroySession(token);
      if (session) {
        await appendAudit({
          eventType: 'AUTH_LOGOUT',
          identityLabel: session.name,
          actorId: session.id,
          actorLabel: writerName(session),
          action: 'Logout',
          justification: 'Sessão encerrada pelo usuário.',
          evidence: 'SESSION-END',
          payload: { role: session.role },
        }).catch(() => {});
      }
    }
    clearSessionCookie(reply);
    return { ok: true };
  });

  app.get('/api/auth/session', async (request) => {
    const token = request.cookies?.[SESSION_COOKIE];
    if (!token) return { user: null };
    const user = await resolveSession(token);
    return { user: user ? { ...user, roleLabel: roleLabel(user.role) } : null };
  });

  app.get('/api/config', async () => {
    const response = {
      appMode: config.appMode,
      demoHints: config.demoHints,
      totpIssuer: config.totpIssuer,
    };

    if (config.demoHints) {
      const users = await query(
        `SELECT name, email, role, title FROM users WHERE disabled = false ORDER BY role, name`,
      );
      response.demoPassword = config.demoPassword;
      response.demoAccounts = users.rows.map((row) => ({
        name: row.name,
        email: row.email,
        role: row.role,
        roleLabel: roleLabel(row.role),
        title: row.title,
      }));
    }

    return response;
  });

  app.get('/api/setup', async (request) => {
    if (!config.setupToken || !safeEqual(request.query?.token ?? '', config.setupToken)) {
      throw httpError(404, 'Não encontrado.', 'NOT_FOUND');
    }

    const user = await one(
      `SELECT name, email, totp_secret FROM users WHERE totp_enabled = true ORDER BY name LIMIT 1`,
    );
    if (!user) throw httpError(404, 'Nenhum usuário TOTP configurado.', 'NOT_FOUND');

    const secret = decryptTotpSecret(user.totp_secret);
    const uri = totpProvisioningUri(user.email, secret);
    const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 320 });
    const accounts = await query(
      `SELECT name, email, role, title FROM users WHERE disabled = false ORDER BY role, name`,
    );

    return {
      issuer: config.totpIssuer,
      secret,
      uri,
      qrDataUrl,
      accounts: accounts.rows,
      warning:
        'Segredo TOTP compartilhado apenas no ambiente de demonstração. Em produção, use um segredo por usuário.',
    };
  });
}
