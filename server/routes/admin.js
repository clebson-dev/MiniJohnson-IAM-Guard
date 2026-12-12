import { z } from 'zod';
import { config } from '../config.js';
import { one, query } from '../db.js';
import {
  authenticate,
  createEnrollmentToken,
  encryptTotpSecret,
  generateTotpSecret,
  requireRole,
  revokeUserSessions,
} from '../auth.js';
import { appendAudit } from '../audit.js';
import { httpError, roleLabel, sha256, writerName } from '../utils.js';

const userIdSchema = z.string().uuid('Selecione um usuário válido.');

const enrollmentLinkSchema = z.object({
  ttlMinutes: z.number().int().min(5).max(60).optional(),
});

function parseUserId(value) {
  const parsed = userIdSchema.safeParse(value);
  if (!parsed.success) {
    throw httpError(400, 'Selecione um usuário válido.', 'VALIDATION');
  }
  return parsed.data;
}

function parseBody(schema, body) {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw httpError(400, issue?.message || 'Dados inválidos.', 'VALIDATION');
  }
  return parsed.data;
}

function publicOrigin(request) {
  if (config.appOrigin) {
    try {
      return new URL(config.appOrigin).origin;
    } catch {
      // APP_ORIGIN inválido: cai para o host da requisição.
    }
  }
  return `${request.protocol}://${request.headers.host}`;
}

function mapAdminUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    roleLabel: roleLabel(row.role),
    title: row.title,
    totpEnabled: row.totp_enabled,
    totpEnrolledAt: row.totp_enrolled_at,
    disabled: row.disabled,
    enrollmentLinkExpiresAt: row.enrollment_link_expires_at,
  };
}

export default async function adminRoutes(app) {
  /**
   * Lista de contas para o painel administrativo. Nunca retorna segredos TOTP
   * nem o token dos links (o banco guarda apenas o hash).
   */
  app.get(
    '/api/admin/users',
    { preHandler: [authenticate, requireRole('ADMIN')] },
    async () => {
      const result = await query(
        `SELECT u.id, u.name, u.email, u.role, u.title, u.totp_enabled,
                u.totp_enrolled_at, u.disabled, e.expires_at AS enrollment_link_expires_at
           FROM users u
           LEFT JOIN LATERAL (
             SELECT expires_at
               FROM enrollment_tokens
              WHERE user_id = u.id AND used_at IS NULL AND expires_at > now()
              ORDER BY created_at DESC
              LIMIT 1
           ) e ON true
          ORDER BY u.role, u.name`,
      );

      return {
        users: result.rows.map(mapAdminUser),
        enrollmentLinkMinutes: config.enrollmentLinkMinutes,
      };
    },
  );

  /**
   * Gera um link one-time (hash no banco, token no fragmento da URL) para o
   * usuário configurar o autenticador. O segredo pendente é novo; o TOTP atual,
   * se existir, continua válido até a conclusão do link.
   */
  app.post(
    '/api/admin/users/:userId/enrollment-link',
    {
      preHandler: [authenticate, requireRole('ADMIN')],
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request) => {
      const userId = parseUserId(request.params?.userId);
      const body = parseBody(enrollmentLinkSchema, request.body);

      const user = await one(
        `SELECT id, name, email, role, title, totp_enabled
           FROM users
          WHERE id = $1 AND disabled = false`,
        [userId],
      );
      if (!user) {
        throw httpError(404, 'Usuário não encontrado ou desativado.', 'USER_NOT_FOUND');
      }

      const secret = generateTotpSecret();
      await query(
        `UPDATE users
            SET totp_pending_secret = $1,
                totp_pending_created_at = now()
          WHERE id = $2`,
        [encryptTotpSecret(secret), user.id],
      );

      const link = await createEnrollmentToken(
        user.id,
        request.user.id,
        request,
        body.ttlMinutes ?? config.enrollmentLinkMinutes,
      );
      const url = `${publicOrigin(request)}/enroll.html#token=${link.token}`;

      await appendAudit({
        eventType: 'AUTH_ENROLLMENT_LINK_CREATED',
        identityLabel: user.name,
        actorId: request.user.id,
        actorLabel: writerName(request.user),
        action: 'Link de configuração de autenticador gerado',
        justification:
          'Link one-time com validade curta para o usuário configurar o TOTP individual.',
        evidence: `ENROLL-LINK-${sha256(link.token).slice(0, 12)}`,
        payload: {
          targetUserId: user.id,
          targetEmail: user.email,
          expiresAt: link.expiresAt.toISOString(),
          ttlMinutes: body.ttlMinutes ?? config.enrollmentLinkMinutes,
        },
      });

      return {
        ok: true,
        link: url,
        expiresAt: link.expiresAt.toISOString(),
        user: mapAdminUser({ ...user, enrollment_link_expires_at: link.expiresAt }),
      };
    },
  );

  /**
   * Reset assistido: apaga o TOTP atual, os códigos de recuperação e os links
   * pendentes, e revoga as sessões. No próximo login o próprio usuário vê o
   * QR de enrolment; um ADMIN também pode gerar um link one-time.
   */
  app.post(
    '/api/admin/users/:userId/reset-totp',
    {
      preHandler: [authenticate, requireRole('ADMIN')],
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request) => {
      const userId = parseUserId(request.params?.userId);

      const user = await one(
        'SELECT id, name, email, role, title FROM users WHERE id = $1 AND disabled = false',
        [userId],
      );
      if (!user) {
        throw httpError(404, 'Usuário não encontrado ou desativado.', 'USER_NOT_FOUND');
      }

      await query(
        `UPDATE users
            SET totp_secret = NULL,
                totp_pending_secret = NULL,
                totp_pending_created_at = NULL,
                totp_enabled = false,
                totp_enrolled_at = NULL,
                recovery_codes = NULL
          WHERE id = $1`,
        [user.id],
      );
      await query(
        'UPDATE enrollment_tokens SET used_at = now() WHERE user_id = $1 AND used_at IS NULL',
        [user.id],
      );
      await revokeUserSessions(user.id);

      await appendAudit({
        eventType: 'AUTH_TOTP_RESET',
        identityLabel: user.name,
        actorId: request.user.id,
        actorLabel: writerName(request.user),
        action: 'Autenticador TOTP redefinido pelo administrador',
        justification:
          'Reset assistido de MFA: segredo e códigos de recuperação removidos e sessões revogadas.',
        evidence: `MFA-RESET-${user.id.slice(0, 8)}`,
        payload: { targetUserId: user.id, targetEmail: user.email },
      });

      return { ok: true, user: mapAdminUser(user) };
    },
  );
}
