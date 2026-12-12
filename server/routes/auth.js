import crypto from 'node:crypto';
import { z } from 'zod';
import QRCode from 'qrcode';
import { config } from '../config.js';
import { one, query } from '../db.js';
import {
  CHALLENGE_COOKIE,
  SESSION_COOKIE,
  clearChallengeCookie,
  clearSessionCookie,
  consumeEnrollmentToken,
  createChallenge,
  createSession,
  decryptTotpSecret,
  deleteChallenge,
  destroySession,
  encryptTotpSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  invalidateEnrollmentToken,
  markEnrollmentPasswordVerified,
  normalizeEmail,
  registerChallengeAttempt,
  registerEnrollmentTokenAttempt,
  resolveChallenge,
  resolveEnrollmentToken,
  resolveSession,
  revokeUserSessions,
  setChallengeCookie,
  setSessionCookie,
  totpProvisioningUri,
  verifyPassword,
  verifyTotp,
} from '../auth.js';
import { appendAudit } from '../audit.js';
import { httpError, mapUser, maskEmail, roleLabel, writerName } from '../utils.js';

const loginSchema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(8).max(200),
});

const mfaSchema = z.object({
  token: z.string().trim().min(6).max(20),
});

const enrollmentTokenSchema = z.object({
  token: z.string().trim().min(20).max(200),
});

const enrollmentPasswordSchema = z.object({
  token: z.string().trim().min(20).max(200),
  password: z.string().min(8).max(200),
});

const enrollmentVerifySchema = z.object({
  token: z.string().trim().min(20).max(200),
  code: z.string().trim().min(6).max(20),
});

const MFA_MAX_ATTEMPTS = 5;
const PENDING_SECRET_MINUTES = 20;

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function createEnrollmentChallenge(user, request, reply) {
  const pendingSecret = decryptTotpSecret(user.totp_pending_secret);
  const pendingAge = user.totp_pending_created_at
    ? Date.now() - new Date(user.totp_pending_created_at).getTime()
    : Number.POSITIVE_INFINITY;
  const canReuse = pendingSecret && pendingAge < PENDING_SECRET_MINUTES * 60_000;
  const secret = canReuse ? pendingSecret : generateTotpSecret();

  if (!canReuse) {
    await query(
      `UPDATE users
          SET totp_pending_secret = $1,
              totp_pending_created_at = now(),
              totp_enabled = false
        WHERE id = $2`,
      [encryptTotpSecret(secret), user.id],
    );
  }

  const challenge = await createChallenge(user, 'ENROLL', request);
  setChallengeCookie(reply, challenge.token, challenge.expiresAt);
  const uri = totpProvisioningUri(user.email, secret);
  const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 320 });

  return {
    status: 'enrollment_required',
    email: user.email,
    issuer: config.totpIssuer,
    challengeExpiresAt: challenge.expiresAt.toISOString(),
    enrollment: {
      secret,
      uri,
      qrDataUrl,
    },
  };
}

async function loadEnrollmentToken(token) {
  const row = await resolveEnrollmentToken(token);
  if (!row) {
    throw httpError(
      404,
      'Link de configuração inválido ou expirado. Solicite um novo link ao administrador.',
      'ENROLLMENT_LINK_INVALID',
    );
  }

  const attempts = await registerEnrollmentTokenAttempt(token);
  if (attempts !== null && attempts > MFA_MAX_ATTEMPTS) {
    await invalidateEnrollmentToken(token);
    throw httpError(
      429,
      'Muitas tentativas neste link. Solicite um novo link ao administrador.',
      'ENROLLMENT_TOO_MANY_ATTEMPTS',
    );
  }

  return row;
}

async function loadChallenge(request, reply, purpose) {
  const token = request.cookies?.[CHALLENGE_COOKIE];
  if (!token) {
    clearChallengeCookie(reply);
    throw httpError(
      401,
      'A verificação de dois fatores expirou. Informe e-mail e senha novamente.',
      'MFA_CHALLENGE_EXPIRED',
    );
  }

  const challenge = await resolveChallenge(token);
  if (!challenge || challenge.purpose !== purpose) {
    clearChallengeCookie(reply);
    throw httpError(
      401,
      challenge?.purpose === 'ENROLL'
        ? 'Conclua a configuração do autenticador para continuar.'
        : 'A verificação de dois fatores expirou. Informe e-mail e senha novamente.',
      challenge?.purpose === 'ENROLL' ? 'ENROLLMENT_REQUIRED' : 'MFA_CHALLENGE_EXPIRED',
    );
  }

  const attempts = await registerChallengeAttempt(token);
  if (attempts !== null && attempts > MFA_MAX_ATTEMPTS) {
    await deleteChallenge(token);
    clearChallengeCookie(reply);
    throw httpError(
      429,
      'Muitas tentativas de código. Aguarde alguns minutos e faça login novamente.',
      'MFA_TOO_MANY_ATTEMPTS',
    );
  }

  return { token, challenge };
}

export default async function authRoutes(app) {
  /**
   * Etapa 1: valida e-mail e senha. Não cria sessão. Retorna um desafio
   * curto (cookie mj_mfa) para TOTP ou para enrolment individual.
   */
  app.post(
    '/api/auth/login',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe e-mail e senha válidos.', 'INVALID_LOGIN');
      }

      const { email, password } = parsed.data;
      const user = await one('SELECT * FROM users WHERE email = $1', [normalizeEmail(email)]);
      const genericError = httpError(401, 'E-mail ou senha inválidos.', 'INVALID_CREDENTIALS');

      if (!user || user.disabled) throw genericError;

      const passwordOk = await verifyPassword(user.password_hash, password);
      if (!passwordOk) throw genericError;

      const secret = decryptTotpSecret(user.totp_secret);
      if (!user.totp_enabled || !secret) {
        return createEnrollmentChallenge(user, request, reply);
      }

      const challenge = await createChallenge(user, 'LOGIN', request);
      setChallengeCookie(reply, challenge.token, challenge.expiresAt);

      return {
        status: 'totp_required',
        email: user.email,
        challengeExpiresAt: challenge.expiresAt.toISOString(),
      };
    },
  );

  /**
   * Etapa 2 do login: valida TOTP individual (ou código de recuperação) e
   * somente então cria a sessão.
   */
  app.post(
    '/api/auth/login/totp',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = mfaSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe o código de 6 dígitos ou um código de recuperação.', 'INVALID_MFA');
      }

      const { token, challenge } = await loadChallenge(request, reply, 'LOGIN');
      const code = parsed.data.token;

      let method = 'TOTP';
      let valid = verifyTotp(code, decryptTotpSecret(challenge.totp_secret));

      if (!valid) {
        const recoveryHash = hashRecoveryCode(code);
        if (recoveryHash) {
          // Consumo atômico: só remove se o hash ainda estiver na lista.
          const consumed = await one(
            `UPDATE users
                SET recovery_codes = recovery_codes - $1::text
              WHERE id = $2 AND recovery_codes ? $1::text
              RETURNING id`,
            [recoveryHash, challenge.id],
          );
          if (consumed) {
            valid = true;
            method = 'RECOVERY_CODE';
          }
        }
      }

      if (!valid) {
        throw httpError(401, 'Código inválido ou expirado.', 'INVALID_MFA');
      }

      await deleteChallenge(token);
      clearChallengeCookie(reply);

      const session = await createSession(challenge, request);
      setSessionCookie(reply, session.token, session.expiresAt);

      await appendAudit({
        eventType: 'AUTH_LOGIN',
        identityLabel: challenge.name,
        actorId: challenge.id,
        actorLabel: writerName(challenge),
        action:
          method === 'RECOVERY_CODE'
            ? 'Login com senha + código de recuperação'
            : 'Login com senha + TOTP individual',
        justification:
          method === 'RECOVERY_CODE'
            ? 'Autenticação local em duas etapas com consumo de código de recuperação.'
            : 'Autenticação local em duas etapas com senha Argon2id e TOTP individual.',
        evidence: `SESSION-${session.token.slice(0, 8)}`,
        payload: { role: challenge.role, ip: request.ip, method },
      }).catch((error) => app.log.error({ err: error }, 'falha ao auditar login'));

      return { user: mapUser(challenge), method };
    },
  );

  /**
   * Conclusão do enrolment: confirma o primeiro código do segredo pendente,
   * ativa o TOTP e devolve os códigos de recuperação (exibidos uma única vez).
   */
  app.post(
    '/api/auth/enroll/verify',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      const parsed = mfaSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe o código de 6 dígitos do autenticador.', 'INVALID_MFA');
      }

      const { token, challenge } = await loadChallenge(request, reply, 'ENROLL');
      const secret = decryptTotpSecret(challenge.totp_pending_secret);
      if (!secret || !verifyTotp(parsed.data.token, secret)) {
        throw httpError(401, 'Código inválido. Gere um novo código no autenticador.', 'INVALID_MFA');
      }

      const recoveryCodes = generateRecoveryCodes();
      const hashedCodes = recoveryCodes.map(hashRecoveryCode);

      await query(
        `UPDATE users
            SET totp_secret = $1,
                totp_pending_secret = NULL,
                totp_pending_created_at = NULL,
                totp_enabled = true,
                totp_enrolled_at = now(),
                recovery_codes = $2::jsonb
          WHERE id = $3`,
        [encryptTotpSecret(secret), JSON.stringify(hashedCodes), challenge.id],
      );

      await deleteChallenge(token);
      clearChallengeCookie(reply);

      const session = await createSession(challenge, request);
      setSessionCookie(reply, session.token, session.expiresAt);

      await appendAudit({
        eventType: 'AUTH_TOTP_ENROLLED',
        identityLabel: challenge.name,
        actorId: challenge.id,
        actorLabel: writerName(challenge),
        action: 'Enrolment de TOTP individual',
        justification: 'Segundo fator configurado pelo próprio usuário com código de recuperação.',
        evidence: `MFA-${challenge.id.slice(0, 8)}`,
        payload: { role: challenge.role, ip: request.ip, recoveryCodes: recoveryCodes.length },
      }).catch((error) => app.log.error({ err: error }, 'falha ao auditar enrolment'));

      return { user: mapUser(challenge), recoveryCodes };
    },
  );

  /**
   * Link one-time de configuração (gerado por um ADMIN): etapa 1 apenas
   * identifica a conta de forma mascarada. O token vai no fragmento da URL e
   * nunca é registrado em logs de servidor.
   */
  app.post(
    '/api/enrollment/inspect',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => {
      const parsed = enrollmentTokenSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(404, 'Link de configuração inválido ou expirado.', 'ENROLLMENT_LINK_INVALID');
      }

      const row = await resolveEnrollmentToken(parsed.data.token);
      if (!row) {
        throw httpError(
          404,
          'Link de configuração inválido ou expirado. Solicite um novo link ao administrador.',
          'ENROLLMENT_LINK_INVALID',
        );
      }

      return {
        status: 'password_required',
        emailMasked: maskEmail(row.email),
        expiresAt: row.expires_at,
      };
    },
  );

  /**
   * Etapa 2 do link: confirma a senha atual e revela o QR/segredo pendente.
   * O segredo só é exibido depois da senha, mesmo com o link em mãos.
   */
  app.post(
    '/api/enrollment/start',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request) => {
      const parsed = enrollmentPasswordSchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe o link e a senha atual.', 'INVALID_ENROLLMENT');
      }

      const row = await loadEnrollmentToken(parsed.data.token);
      const passwordOk = await verifyPassword(row.password_hash, parsed.data.password);
      if (!passwordOk) {
        throw httpError(401, 'Senha incorreta.', 'INVALID_CREDENTIALS');
      }

      let secret = decryptTotpSecret(row.totp_pending_secret);
      if (!secret) {
        secret = generateTotpSecret();
        await query(
          `UPDATE users
              SET totp_pending_secret = $1,
                  totp_pending_created_at = now(),
                  totp_enabled = false
            WHERE id = $2`,
          [encryptTotpSecret(secret), row.id],
        );
      }

      await markEnrollmentPasswordVerified(parsed.data.token);

      const uri = totpProvisioningUri(row.email, secret);
      const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 320 });

      await appendAudit({
        eventType: 'AUTH_ENROLLMENT_LINK_OPENED',
        identityLabel: row.name,
        actorId: row.id,
        actorLabel: writerName(row),
        action: 'Link de configuração de autenticador aberto',
        justification: 'Senha atual confirmada antes de exibir o QR Code do novo TOTP.',
        evidence: `ENROLL-LINK-${row.id.slice(0, 8)}`,
        payload: { ip: request.ip, method: 'ENROLLMENT_LINK' },
      }).catch((error) => app.log.error({ err: error }, 'falha ao auditar abertura de link'));

      return {
        status: 'totp_required',
        email: row.email,
        issuer: config.totpIssuer,
        expiresAt: row.expires_at,
        enrollment: { secret, uri, qrDataUrl },
      };
    },
  );

  /**
   * Etapa 3 do link: valida o primeiro código TOTP, ativa o autenticador,
   * consome o link, revoga sessões antigas e devolve os códigos de recuperação.
   */
  app.post(
    '/api/enrollment/verify',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const parsed = enrollmentVerifySchema.safeParse(request.body);
      if (!parsed.success) {
        throw httpError(400, 'Informe o código de 6 dígitos do autenticador.', 'INVALID_MFA');
      }

      const row = await loadEnrollmentToken(parsed.data.token);
      if (!row.password_verified_at) {
        throw httpError(
          401,
          'Confirme sua senha novamente antes de ativar o autenticador.',
          'ENROLLMENT_PASSWORD_REQUIRED',
        );
      }

      const secret = decryptTotpSecret(row.totp_pending_secret);
      if (!secret || !verifyTotp(parsed.data.code, secret)) {
        throw httpError(401, 'Código inválido. Gere um novo código no autenticador.', 'INVALID_MFA');
      }

      const recoveryCodes = generateRecoveryCodes();
      const hashedCodes = recoveryCodes.map(hashRecoveryCode);

      const consumedUserId = await consumeEnrollmentToken(parsed.data.token);
      if (!consumedUserId) {
        throw httpError(
          404,
          'Link de configuração inválido ou expirado. Solicite um novo link ao administrador.',
          'ENROLLMENT_LINK_INVALID',
        );
      }

      const updated = await one(
        `UPDATE users
            SET totp_secret = $1,
                totp_pending_secret = NULL,
                totp_pending_created_at = NULL,
                totp_enabled = true,
                totp_enrolled_at = now(),
                recovery_codes = $2::jsonb
          WHERE id = $3 AND disabled = false
          RETURNING id, name, email, role, title, totp_enabled`,
        [encryptTotpSecret(secret), JSON.stringify(hashedCodes), consumedUserId],
      );

      if (!updated) {
        throw httpError(404, 'Conta indisponível.', 'ENROLLMENT_USER_UNAVAILABLE');
      }

      await revokeUserSessions(updated.id);
      const session = await createSession(updated, request);
      setSessionCookie(reply, session.token, session.expiresAt);
      clearChallengeCookie(reply);

      await appendAudit({
        eventType: 'AUTH_TOTP_ENROLLED',
        identityLabel: updated.name,
        actorId: updated.id,
        actorLabel: writerName(updated),
        action: 'Enrolment de TOTP individual via link one-time',
        justification: 'Autenticador configurado pelo próprio usuário após confirmação de senha.',
        evidence: `MFA-${updated.id.slice(0, 8)}`,
        payload: {
          role: updated.role,
          ip: request.ip,
          recoveryCodes: recoveryCodes.length,
          method: 'ENROLLMENT_LINK',
        },
      }).catch((error) => app.log.error({ err: error }, 'falha ao auditar enrolment por link'));

      return { ok: true, user: mapUser(updated), recoveryCodes };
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

  /**
   * Página operacional de bootstrap (protegida por SETUP_TOKEN). Mostra um
   * QR Code e o segredo individual de cada conta para configurar o
   * autenticador pela primeira vez.
   */
  app.get('/api/setup', async (request) => {
    if (!config.setupEnabled) {
      throw httpError(404, 'Não encontrado.', 'NOT_FOUND');
    }
    if (!config.setupToken || !safeEqual(request.query?.token ?? '', config.setupToken)) {
      throw httpError(404, 'Não encontrado.', 'NOT_FOUND');
    }

    const accounts = await query(
      `SELECT name, email, role, title, totp_secret, totp_enrolled_at
         FROM users
        WHERE disabled = false
        ORDER BY role, name`,
    );

    const result = [];
    for (const account of accounts.rows) {
      const secret = decryptTotpSecret(account.totp_secret);
      if (!secret) continue;
      const uri = totpProvisioningUri(account.email, secret);
      const qrDataUrl = await QRCode.toDataURL(uri, { margin: 1, width: 240 });
      result.push({
        name: account.name,
        email: account.email,
        role: account.role,
        roleLabel: roleLabel(account.role),
        title: account.title,
        secret,
        uri,
        qrDataUrl,
        enrolledAt: account.totp_enrolled_at,
      });
    }

    return {
      issuer: config.totpIssuer,
      accounts: result,
      warning:
        'Página protegida pelo SETUP_TOKEN. Cada conta tem um segredo TOTP individual; nunca compartilhe este link ou os segredos.',
    };
  });
}
