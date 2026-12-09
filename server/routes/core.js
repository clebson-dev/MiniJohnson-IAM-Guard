import { z } from 'zod';
import { config } from '../config.js';
import { one, query, withTransaction } from '../db.js';
import {
  authenticate,
  canApproveRequests,
  requireRole,
} from '../auth.js';
import { appendAudit, verifyAuditChain } from '../audit.js';
import { assessIdentity, XAI_POLICY_VERSION } from '../xai.js';
import {
  addDaysIso,
  csvEscape,
  formatDateBr,
  formatDateTimeBr,
  httpError,
  isPrivilegedPermission,
  isPastDate,
  mapAudit,
  mapIdentity,
  mapRequest,
  reducedPermission,
  roleLabel,
  todayIso,
  writerName,
} from '../utils.js';

const IDENTITY_COLUMNS = `
  i.id, i.code, i.name, i.permission, i.previous_permission, i.controls,
  i.type, i.last_login_at, i.mfa, i.pam_jit, i.is_nhi, i.risk,
  i.ai_recommendation, i.ai_reason, i.decision, i.decision_deadline,
  i.decision_justification, i.decision_evidence, i.status, i.valid_from,
  i.valid_until, i.campaign_id, i.owner_id, i.contract_id, i.vendor_id, i.system_id,
  v.name AS vendor_name, s.name AS system_name,
  o.name AS owner_name, o.title AS owner_title,
  c.ends_on AS contract_ends_on, c.status AS contract_status
`;

const IDENTITY_FROM = `
  FROM identities i
  LEFT JOIN vendors v ON v.id = i.vendor_id
  LEFT JOIN systems s ON s.id = i.system_id
  LEFT JOIN users o ON o.id = i.owner_id
  LEFT JOIN contracts c ON c.id = i.contract_id
`;

const CONNECTORS = [
  {
    name: 'Jira Service Management',
    mode: 'dry-run',
    note: 'Tickets e transições são simulados localmente; a interface do conector está preparada para a API real.',
  },
  {
    name: 'Microsoft Entra ID',
    mode: 'dry-run',
    note: 'Provisionamento e revogação de contas são registrados como intenção; nenhuma chamada ao tenant real é feita.',
  },
  {
    name: 'BeyondTrust PAM',
    mode: 'dry-run',
    note: 'Sessões JIT e cofres são representados por metadados; a gravação real de sessão fica para a fase 2.',
  },
  {
    name: 'ERP / RH',
    mode: 'dry-run',
    note: 'Status de contrato é mantido no banco local e pode ser sincronizado por webhook na fase 2.',
  },
];

function parseBody(schema, body) {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw httpError(400, issue?.message || 'Dados inválidos.', 'VALIDATION');
  }
  return parsed.data;
}

const requestSchema = z.object({
  identityName: z.string().trim().min(3, 'Informe o nome do terceiro.').max(160),
  vendorId: z.string().uuid('Selecione um fornecedor válido.'),
  systemId: z.string().uuid('Selecione um sistema válido.'),
  permission: z.string().trim().min(3, 'Informe a permissão solicitada.').max(200),
  justification: z.string().trim().min(10, 'A justificativa deve ter ao menos 10 caracteres.').max(2000),
  contractEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data de término do contrato.'),
  ownerId: z.string().uuid('Selecione o proprietário interno.'),
  privileged: z.boolean().optional(),
});

const approvalSchema = z.object({
  justification: z.string().trim().min(5, 'Informe a justificativa da aprovação.').max(2000),
});

const rejectionSchema = z.object({
  justification: z.string().trim().min(5, 'Informe o motivo da rejeição.').max(2000),
});

const decisionSchema = z.object({
  action: z.enum(['Manter', 'Reduzir', 'Revogar']),
  deadline: z.string().trim().min(2, 'Informe o novo prazo.').max(120),
  justification: z.string().trim().min(10, 'A justificativa deve ter ao menos 10 caracteres.').max(2000),
  evidence: z.string().trim().min(3, 'Informe a evidência (ticket/log/contrato).').max(300),
});

const abacSchema = z.object({
  contractActive: z.boolean(),
  mfaValid: z.boolean(),
  ttlValid: z.boolean(),
  pamAccess: z.boolean(),
  identityId: z.string().trim().max(60).optional().nullable(),
});

const lifecycleSchema = z.object({
  type: z.enum(['fim_contrato', 'mudanca_funcao', 'inatividade']),
  identityId: z.string().trim().min(1, 'Selecione uma identidade.'),
});

function parseDateOnly(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''));
}

function evaluateAbac(attributes) {
  if (!attributes.contractActive || !attributes.ttlValid) {
    return {
      tone: 'rose',
      decision: 'NEGADO',
      title: 'ACESSO NEGADO (ABAC):',
      message: `${
        !attributes.contractActive ? 'Contrato encerrado no ERP/RH.' : 'Janela de validade (TTL) expirada.'
      } Mesmo com MFA ou papel RBAC prévio, a sessão é bloqueada automaticamente.`,
    };
  }

  if (!attributes.mfaValid) {
    return {
      tone: 'amber',
      decision: 'DESAFIO_MFA',
      title: 'DESAFIO MFA EXIGIDO:',
      message: 'Contrato válido, mas autenticação forte (FIDO2/Authenticator) não confirmada.',
    };
  }

  if (!attributes.pamAccess) {
    return {
      tone: 'amber',
      decision: 'RESTRITO',
      title: 'ACESSO RESTRITO (SEM PRIVILÉGIO):',
      message:
        'Permitido apenas em nível padrão (Jira/QA). Operações administrativas bloqueadas fora do BeyondTrust PAM.',
    };
  }

  return {
    tone: 'emerald',
    decision: 'PERMITIDO',
    title: 'ACESSO PERMITIDO (ABAC):',
    message:
      'Contrato ativo, MFA validado, TTL vigente e sessão privilegiada autorizada via BeyondTrust PAM com gravação.',
  };
}

async function identitiesFor(client = query) {
  const result = await client(
    `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} ORDER BY i.id ASC`,
  );
  return result.rows.map(mapIdentity);
}

async function findOrphans(client) {
  const result = await client.query(
    `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM}
      WHERE i.status = 'Ativo'
        AND (
          c.status = 'Encerrado' OR c.ends_on < current_date
          OR (i.last_login_at IS NOT NULL AND i.last_login_at < now() - interval '30 days')
        )
      ORDER BY i.name ASC`,
  );
  return result.rows.map(mapIdentity);
}

async function nextIdentityId(db) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['minijohnson.identity_id']);
  const result = await db.query(
    `SELECT coalesce(max((regexp_match(id, '([0-9]+)$'))[1]::int), 0) + 1 AS next
       FROM identities WHERE id LIKE 'ID-%'`,
  );
  return `ID-${String(result.rows[0].next).padStart(3, '0')}`;
}

async function nextRequestId(db) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['minijohnson.request_id']);
  const result = await db.query(
    `SELECT coalesce(max((regexp_match(id, '([0-9]+)$'))[1]::int), 0) + 1 AS next
       FROM requests WHERE id LIKE 'REQ-%'`,
  );
  return {
    id: `REQ-${new Date().getFullYear()}-${String(result.rows[0].next).padStart(3, '0')}`,
    ticket: `JIRA-${5200 + result.rows[0].next}`,
  };
}

async function loadRequestWithApprovals(db, id) {
  const result = await db.query(
    `SELECT r.*, u.name AS requester_name, v.name AS vendor_name,
            s.name AS system_name, o.name AS owner_name
       FROM requests r
       JOIN users u ON u.id = r.requester_id
       JOIN vendors v ON v.id = r.vendor_id
       JOIN systems s ON s.id = r.system_id
       JOIN users o ON o.id = r.owner_id
      WHERE r.id = $1`,
    [id],
  );
  const row = result.rows[0];
  if (!row) return null;
  const approvals = await db.query(
    `SELECT a.stage, a.decision, a.justification, a.created_at, u.name AS approver_name
       FROM approvals a JOIN users u ON u.id = a.approver_id
      WHERE a.request_id = $1 ORDER BY a.created_at ASC`,
    [id],
  );
  row.approvals = approvals.rows.map((approval) => ({
    stage: approval.stage,
    decision: approval.decision,
    justification: approval.justification,
    approver: approval.approver_name,
    createdAt: formatDateTimeBr(approval.created_at),
  }));
  return row;
}

async function provisionIdentity(db, requestRow, actor) {
  const identityId = await nextIdentityId(db);
  const contractCode = `CT-${requestRow.ticket}`;
  const contract = await db.query(
    `INSERT INTO contracts (vendor_id, code, starts_on, ends_on, status)
     VALUES ($1, $2, current_date, $3, 'Ativo')
     ON CONFLICT (code) DO UPDATE SET ends_on = EXCLUDED.ends_on, status = 'Ativo'
     RETURNING id`,
    [requestRow.vendor_id, contractCode, requestRow.contract_end_date],
  );

  const maxTtl = addDaysIso(null, 90);
  const validUntil =
    String(requestRow.contract_end_date) < maxTtl ? String(requestRow.contract_end_date) : maxTtl;

  const assessment = assessIdentity({
    contract_ends_on: requestRow.contract_end_date,
    contract_status: 'Ativo',
    last_login_at: null,
    permission: requestRow.permission,
    is_nhi: false,
    mfa: true,
    valid_until: validUntil,
  });

  const deadline = `90 dias (até ${formatDateBr(validUntil)})`;

  await db.query(
    `INSERT INTO identities
      (id, code, name, vendor_id, type, system_id, permission, controls, owner_id, contract_id,
       last_login_at, mfa, pam_jit, is_nhi, risk, ai_recommendation, ai_reason, decision,
       decision_deadline, status, valid_from, valid_until, campaign_id)
     VALUES ($1,$1,$2,$3,$4,$5,$6,$7,$8,$9,NULL,true,$10,false,$11,$12,$13,
             'Pendente',$14,'Ativo',current_date,$15,'CAMP-Q4-2026')`,
    [
      identityId,
      requestRow.identity_name,
      requestRow.vendor_id,
      requestRow.type,
      requestRow.system_id,
      requestRow.permission,
      requestRow.privileged
        ? 'Conta Individual + MFA + Dupla Aprovação + Sessão PAM Gravada'
        : 'Conta Individual + MFA + ABAC + TTL',
      requestRow.owner_id,
      contract.rows[0].id,
      requestRow.privileged,
      assessment.risk,
      assessment.recommendation,
      assessment.reason,
      deadline,
      validUntil,
    ],
  );

  await db.query(
    `UPDATE requests
        SET status = 'Provisionada', provisioned_identity_id = $2, updated_at = now()
      WHERE id = $1`,
    [requestRow.id, identityId],
  );

  await appendAudit(
    {
      eventType: 'IDENTITY_PROVISIONED',
      identityId,
      identityLabel: requestRow.identity_name,
      actorId: actor.id,
      actorLabel: writerName(actor),
      action: 'Provisionamento (ABAC + TTL, dry-run)',
      justification: `Solicitação ${requestRow.ticket} aprovada com menor privilégio (${requestRow.permission}).`,
      evidence: requestRow.ticket,
      payload: {
        requestId: requestRow.id,
        validUntil,
        connectors: ['entra-id', 'beyondtrust-pam'],
        mode: 'dry-run',
      },
    },
    db,
  );

  return identityId;
}

async function refreshRequestStatus(db, requestId) {
  return loadRequestWithApprovals(db, requestId);
}

export default async function coreRoutes(app) {
  app.get('/api/health', async () => {
    const db = await one('SELECT now() AS now');
    return { ok: true, database: Boolean(db), time: db?.now ?? null };
  });

  app.get('/api/state', { preHandler: [authenticate] }, async (request) => {
    const [identities, logs, requests, approvals, users, vendors, systems, campaign] =
      await Promise.all([
        query(`SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} ORDER BY i.id ASC`),
        query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 400'),
        query(
          `SELECT r.*, u.name AS requester_name, v.name AS vendor_name,
                  s.name AS system_name, o.name AS owner_name
             FROM requests r
             JOIN users u ON u.id = r.requester_id
             JOIN vendors v ON v.id = r.vendor_id
             JOIN systems s ON s.id = r.system_id
             JOIN users o ON o.id = r.owner_id
            ORDER BY r.created_at DESC`,
        ),
        query(
          `SELECT a.request_id, a.stage, a.decision, a.justification, a.created_at,
                  u.name AS approver_name
             FROM approvals a JOIN users u ON u.id = a.approver_id
            ORDER BY a.created_at ASC`,
        ),
        query('SELECT id, name, email, role, title FROM users WHERE disabled = false ORDER BY role, name'),
        query('SELECT id, name, type FROM vendors ORDER BY name'),
        query('SELECT id, name, criticality FROM systems ORDER BY name'),
        query('SELECT * FROM campaigns ORDER BY starts_on DESC LIMIT 1'),
      ]);

    const approvalsByRequest = new Map();
    for (const approval of approvals.rows) {
      if (!approvalsByRequest.has(approval.request_id)) approvalsByRequest.set(approval.request_id, []);
      approvalsByRequest.get(approval.request_id).push({
        stage: approval.stage,
        decision: approval.decision,
        justification: approval.justification,
        approver: approval.approver_name,
        createdAt: formatDateTimeBr(approval.created_at),
      });
    }

    return {
      user: {
        ...request.user,
        roleLabel: roleLabel(request.user.role),
        canApprove: canApproveRequests(request.user),
      },
      identities: identities.rows.map(mapIdentity),
      auditLogs: logs.rows.map(mapAudit),
      requests: requests.rows.map((row) =>
        mapRequest({ ...row, approvals: approvalsByRequest.get(row.id) ?? [] }),
      ),
      users: users.rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        roleLabel: roleLabel(row.role),
        title: row.title,
      })),
      vendors: vendors.rows,
      systems: systems.rows,
      campaign: campaign.rows[0]
        ? {
            id: campaign.rows[0].id,
            name: campaign.rows[0].name,
            quarter: campaign.rows[0].quarter,
            startsOn: campaign.rows[0].starts_on,
            dueOn: campaign.rows[0].due_on,
            d5On: campaign.rows[0].d5_on,
            d7On: campaign.rows[0].d7_on,
            status: campaign.rows[0].status,
          }
        : null,
      meta: {
        appMode: config.appMode,
        demoResetEnabled: config.appMode === 'demo',
        xaiPolicy: XAI_POLICY_VERSION,
        connectors: CONNECTORS,
        serverTime: new Date().toISOString(),
      },
    };
  });

  // ---------------------------------------------------------------- solicitações
  app.post(
    '/api/requests',
    { preHandler: [authenticate, requireRole('ADMIN', 'SPONSOR', 'IAM_ANALYST')] },
    async (request) => {
      const body = parseBody(requestSchema, request.body);
      if (!parseDateOnly(body.contractEndDate) || isPastDate(body.contractEndDate)) {
        throw httpError(400, 'A data de término do contrato é obrigatória e deve estar no futuro.', 'CONTRACT_END');
      }

      const vendor = await one('SELECT id, name, type FROM vendors WHERE id = $1', [body.vendorId]);
      const system = await one('SELECT id, name FROM systems WHERE id = $1', [body.systemId]);
      const owner = await one('SELECT id, name, role FROM users WHERE id = $1 AND disabled = false', [body.ownerId]);
      if (!vendor || !system || !owner) {
        throw httpError(400, 'Fornecedor, sistema ou proprietário inválido.', 'INVALID_REFERENCE');
      }
      if (owner.id === request.user.id) {
        throw httpError(
          400,
          'Segregação de funções: o solicitante não pode ser o aprovador da própria solicitação.',
          'SOD_VIOLATION',
        );
      }

      const privileged = Boolean(body.privileged) || isPrivilegedPermission(body.permission);

      const ids = await withTransaction(async (db) => {
        const generated = await nextRequestId(db);
        await db.query(
          `INSERT INTO requests
            (id, ticket, requester_id, identity_name, vendor_id, system_id, type, permission,
             justification, contract_end_date, owner_id, privileged, status, created_at, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Pendente',now(),now())`,
          [
            generated.id,
            generated.ticket,
            request.user.id,
            body.identityName,
            body.vendorId,
            body.systemId,
            vendor.type,
            body.permission,
            body.justification,
            body.contractEndDate,
            body.ownerId,
            privileged,
          ],
        );

        await appendAudit(
          {
            eventType: 'REQUEST_CREATED',
            identityLabel: body.identityName,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: 'Solicitação Criada',
            justification: body.justification,
            evidence: generated.ticket,
            payload: {
              requestId: generated.id,
              privileged,
              contractEndDate: body.contractEndDate,
              connector: 'jira',
              mode: 'dry-run',
            },
          },
          db,
        );

        return generated;
      });

      const row = await loadRequestWithApprovals({ query }, ids.id);
      return { request: mapRequest(row) };
    },
  );

  app.get('/api/requests', { preHandler: [authenticate] }, async () => {
    const rows = await query(
      `SELECT r.*, u.name AS requester_name, v.name AS vendor_name,
              s.name AS system_name, o.name AS owner_name
         FROM requests r
         JOIN users u ON u.id = r.requester_id
         JOIN vendors v ON v.id = r.vendor_id
         JOIN systems s ON s.id = r.system_id
         JOIN users o ON o.id = r.owner_id
        ORDER BY r.created_at DESC`,
    );
    return { requests: rows.rows.map((row) => mapRequest({ ...row, approvals: [] })) };
  });

  app.post(
    '/api/requests/:id/approve',
    { preHandler: [authenticate, requireRole('ADMIN', 'APPROVER', 'CISO')] },
    async (request) => {
      const body = parseBody(approvalSchema, request.body);
      const result = await withTransaction(async (db) => {
        const requestRow = await loadRequestWithApprovals(db, request.params.id);
        if (!requestRow) throw httpError(404, 'Solicitação não encontrada.', 'NOT_FOUND');
        if (!['Pendente', 'Aprovada'].includes(requestRow.status)) {
          throw httpError(409, 'Esta solicitação já foi concluída.', 'REQUEST_CLOSED');
        }
        if (requestRow.requester_id === request.user.id) {
          throw httpError(
            403,
            'Segregação de funções: o solicitante não pode aprovar a própria solicitação.',
            'SOD_VIOLATION',
          );
        }

        const ownerApproved = requestRow.approvals.some(
          (approval) => approval.stage === 'OWNER' && approval.decision === 'Aprovado',
        );
        const cisoApproved = requestRow.approvals.some(
          (approval) => approval.stage === 'CISO' && approval.decision === 'Aprovado',
        );

        if (!ownerApproved) {
          if (requestRow.owner_id !== request.user.id && request.user.role !== 'ADMIN') {
            throw httpError(403, 'Somente o proprietário interno da solicitação pode aprovar esta etapa.', 'NOT_OWNER');
          }
          await db.query(
            `INSERT INTO approvals (request_id, approver_id, stage, decision, justification)
             VALUES ($1, $2, 'OWNER', 'Aprovado', $3)`,
            [requestRow.id, request.user.id, body.justification],
          );
        } else if (requestRow.privileged && !cisoApproved) {
          if (!['CISO', 'ADMIN'].includes(request.user.role)) {
            throw httpError(
              403,
              'Acesso privilegiado exige aprovação adicional do CISO.',
              'CISO_REQUIRED',
            );
          }
          await db.query(
            `INSERT INTO approvals (request_id, approver_id, stage, decision, justification)
             VALUES ($1, $2, 'CISO', 'Aprovado', $3)`,
            [requestRow.id, request.user.id, body.justification],
          );
        } else {
          throw httpError(409, 'Todas as aprovações exigidas já foram registradas.', 'ALREADY_APPROVED');
        }

        const current = await loadRequestWithApprovals(db, requestRow.id);
        const currentOwnerApproved = current.approvals.some(
          (approval) => approval.stage === 'OWNER' && approval.decision === 'Aprovado',
        );
        const currentCisoApproved = current.approvals.some(
          (approval) => approval.stage === 'CISO' && approval.decision === 'Aprovado',
        );
        const fullyApproved = currentOwnerApproved && (!current.privileged || currentCisoApproved);

        let identityId = null;
        if (fullyApproved) {
          identityId = await provisionIdentity(db, current, request.user);
        }

        await appendAudit(
          {
            eventType: fullyApproved ? 'REQUEST_APPROVED' : 'APPROVAL_STAGE',
            identityId,
            identityLabel: requestRow.identity_name,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: fullyApproved
              ? 'Solicitação Aprovada e Provisionada'
              : `Aprovação ${requestRow.privileged ? 'do Proprietário' : 'Registrada'}`,
            justification: body.justification,
            evidence: requestRow.ticket,
            payload: {
              requestId: requestRow.id,
              stage: !ownerApproved ? 'OWNER' : 'CISO',
              privileged: requestRow.privileged,
              fullyApproved,
              mode: 'dry-run',
            },
          },
          db,
        );

        return {
          request: await refreshRequestStatus(db, requestRow.id),
          fullyApproved,
          awaitingCiso: current.privileged && currentOwnerApproved && !currentCisoApproved,
          identityId,
        };
      });

      return {
        ok: true,
        fullyApproved: result.fullyApproved,
        awaitingCiso: result.awaitingCiso,
        identityId: result.identityId,
        request: mapRequest(result.request),
      };
    },
  );

  app.post(
    '/api/requests/:id/reject',
    { preHandler: [authenticate, requireRole('ADMIN', 'APPROVER', 'CISO')] },
    async (request) => {
      const body = parseBody(rejectionSchema, request.body);
      const result = await withTransaction(async (db) => {
        const requestRow = await loadRequestWithApprovals(db, request.params.id);
        if (!requestRow) throw httpError(404, 'Solicitação não encontrada.', 'NOT_FOUND');
        if (!['Pendente', 'Aprovada'].includes(requestRow.status)) {
          throw httpError(409, 'Esta solicitação já foi concluída.', 'REQUEST_CLOSED');
        }
        if (requestRow.requester_id === request.user.id) {
          throw httpError(403, 'Segregação de funções: o solicitante não pode decidir a própria solicitação.', 'SOD_VIOLATION');
        }

        const ownerApproved = requestRow.approvals.some(
          (approval) => approval.stage === 'OWNER' && approval.decision === 'Aprovado',
        );
        if (!ownerApproved) {
          if (requestRow.owner_id !== request.user.id && request.user.role !== 'ADMIN') {
            throw httpError(403, 'Somente o proprietário pode rejeitar esta etapa.', 'NOT_OWNER');
          }
        } else if (!['CISO', 'ADMIN'].includes(request.user.role)) {
          throw httpError(403, 'A etapa pendente exige decisão do CISO.', 'CISO_REQUIRED');
        }

        await db.query(
          `INSERT INTO approvals (request_id, approver_id, stage, decision, justification)
           VALUES ($1, $2, $3, 'Rejeitado', $4)`,
          [requestRow.id, request.user.id, ownerApproved ? 'CISO' : 'OWNER', body.justification],
        );
        await db.query(
          `UPDATE requests SET status = 'Rejeitada', updated_at = now() WHERE id = $1`,
          [requestRow.id],
        );
        await appendAudit(
          {
            eventType: 'REQUEST_REJECTED',
            identityLabel: requestRow.identity_name,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: 'Solicitação Rejeitada',
            justification: body.justification,
            evidence: requestRow.ticket,
            payload: { requestId: requestRow.id, stage: ownerApproved ? 'CISO' : 'OWNER' },
          },
          db,
        );
        return loadRequestWithApprovals(db, requestRow.id);
      });

      return { ok: true, request: mapRequest(result) };
    },
  );

  // ---------------------------------------------------------------- campanha
  app.post(
    '/api/identities/:id/decision',
    { preHandler: [authenticate, requireRole('ADMIN', 'APPROVER', 'CISO')] },
    async (request) => {
      const body = parseBody(decisionSchema, request.body);
      const result = await withTransaction(async (db) => {
        const current = await db.query(
          `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} WHERE i.id = $1 FOR UPDATE OF i`,
          [request.params.id],
        );
        const identity = current.rows[0];
        if (!identity) throw httpError(404, 'Identidade não encontrada.', 'NOT_FOUND');
        if (identity.status === 'Revogado') {
          throw httpError(409, 'Esta identidade já foi revogada.', 'ALREADY_REVOKED');
        }

        if (
          request.user.role === 'APPROVER' &&
          identity.owner_id !== request.user.id
        ) {
          throw httpError(
            403,
            'Somente o proprietário do sistema pode recertificar esta identidade.',
            'NOT_OWNER',
          );
        }

        const privileged = isPrivilegedPermission(identity.permission);
        if (privileged && !['CISO', 'ADMIN'].includes(request.user.role)) {
          throw httpError(
            403,
            'Decisão sobre acesso privilegiado exige aprovação do CISO (qualquer ação: Manter, Reduzir ou Revogar).',
            'CISO_REQUIRED',
          );
        }

        let permission = identity.permission;
        let previousPermission = identity.previous_permission;
        let status = identity.status;
        let validUntil = identity.valid_until;
        const nextDeadline = body.deadline;

        if (body.action === 'Manter') {
          status = 'Ativo';
          validUntil = addDaysIso(null, 90);
        } else if (body.action === 'Reduzir') {
          previousPermission = identity.permission;
          permission = reducedPermission(identity.permission);
          status = 'Ativo';
          validUntil = addDaysIso(null, 90);
        } else {
          status = 'Revogado';
          validUntil = todayIso();
        }

        await db.query(
          `UPDATE identities
              SET decision = $2, decision_deadline = $3, decision_justification = $4,
                  decision_evidence = $5, decision_by = $6, decision_at = now(),
                  permission = $7, previous_permission = $8, status = $9, valid_until = $10
            WHERE id = $1`,
          [
            identity.id,
            body.action,
            nextDeadline,
            body.justification,
            body.evidence,
            request.user.id,
            permission,
            previousPermission,
            status,
            validUntil,
          ],
        );

        await appendAudit(
          {
            eventType: 'RECERTIFICATION_DECISION',
            identityId: identity.id,
            identityLabel: identity.name,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: `Recertificação: ${body.action}`,
            justification: body.justification,
            evidence: body.evidence,
            payload: {
              action: body.action,
              previousPermission: identity.permission,
              newPermission: permission,
              status,
              validUntil,
              connector: 'beyondtrust-pam',
              mode: 'dry-run',
            },
          },
          db,
        );

        const updated = await db.query(
          `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} WHERE i.id = $1`,
          [identity.id],
        );
        return updated.rows[0];
      });

      return { identity: mapIdentity(result) };
    },
  );

  app.post(
    '/api/campaigns/:id/triage',
    { preHandler: [authenticate, requireRole('ADMIN', 'IAM_ANALYST')] },
    async (request) => {
      const result = await withTransaction(async (db) => {
        const rows = await db.query(
          `SELECT id, name, ai_recommendation, ai_reason
             FROM identities
            WHERE campaign_id = $1 AND decision = 'Pendente' AND risk = 'Baixo'
            ORDER BY id`,
          [request.params.id],
        );

        for (const row of rows.rows) {
          await db.query(
            `UPDATE identities
                SET decision = $2, decision_justification = $3,
                    decision_evidence = $4, decision_at = now()
              WHERE id = $1`,
            [
              row.id,
              row.ai_recommendation,
              `[Auto-Triagem IA] ${row.ai_reason}`,
              `XAI-AUTO-${row.id}`,
            ],
          );
          await appendAudit(
            {
              eventType: 'XAI_TRIAGE',
              identityId: row.id,
              identityLabel: row.name,
              actorLabel: 'Agente IA (Supervisionado)',
              action: `Triagem Autônoma: ${row.ai_recommendation}`,
              justification: row.ai_reason,
              evidence: `XAI-AUTO-${row.id}`,
              payload: { policy: XAI_POLICY_VERSION, mode: 'supervised', policyEngine: 'deterministic' },
            },
            db,
          );
        }

        return { count: rows.rows.length, names: rows.rows.map((row) => row.name) };
      });

      return {
        ok: true,
        count: result.count,
        names: result.names,
        message:
          result.count > 0
            ? `${result.count} conta(s) de baixo risco triada(s) pelo Agente.`
            : 'Nenhuma conta pendente de baixo risco restante.',
      };
    },
  );

  // ---------------------------------------------------------------- ABAC
  app.post('/api/abac/evaluate', { preHandler: [authenticate] }, async (request) => {
    const body = parseBody(abacSchema, request.body);
    const evaluation = evaluateAbac(body);

    await withTransaction(async (db) => {
      await db.query(
        `INSERT INTO abac_evaluations (identity_id, actor_id, attributes, decision, reason)
         VALUES ($1, $2, $3::jsonb, $4, $5)`,
        [
          body.identityId || null,
          request.user.id,
          JSON.stringify({
            contractActive: body.contractActive,
            mfaValid: body.mfaValid,
            ttlValid: body.ttlValid,
            pamAccess: body.pamAccess,
          }),
          evaluation.decision,
          evaluation.message,
        ],
      );
      await appendAudit(
        {
          eventType: 'ABAC_EVALUATION',
          identityId: body.identityId || null,
          identityLabel: body.identityId || 'Simulador ABAC',
          actorId: request.user.id,
          actorLabel: writerName(request.user),
          action: `Avaliação ABAC: ${evaluation.decision}`,
          justification: evaluation.message,
          evidence: 'ABAC-LIVE-SIM',
          payload: {
            attributes: body,
            result: evaluation.decision,
            policy: 'ABAC-2026.12',
          },
        },
        db,
      );
    });

    return evaluation;
  });

  // ---------------------------------------------------------------- ciclo de vida
  app.post(
    '/api/lifecycle/events',
    { preHandler: [authenticate, requireRole('ADMIN', 'APPROVER', 'CISO', 'IAM_ANALYST')] },
    async (request) => {
      const body = parseBody(lifecycleSchema, request.body);
      const result = await withTransaction(async (db) => {
        const current = await db.query(
          `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} WHERE i.id = $1 FOR UPDATE OF i`,
          [body.identityId],
        );
        const identity = current.rows[0];
        if (!identity) throw httpError(404, 'Identidade não encontrada.', 'NOT_FOUND');
        if (
          request.user.role === 'APPROVER' &&
          identity.owner_id !== request.user.id &&
          request.user.role !== 'CISO'
        ) {
          throw httpError(403, 'Somente o proprietário pode disparar eventos nesta identidade.', 'NOT_OWNER');
        }

        let message = '';
        let assessment = null;

        if (body.type === 'fim_contrato') {
          await db.query(
            `UPDATE contracts SET status = 'Encerrado', ends_on = current_date - 1 WHERE id = $1`,
            [identity.contract_id],
          );
          assessment = {
            recommendation: 'Revogar',
            risk: 'Crítico',
            reason:
              'Evento de fim de contrato recebido do ERP/RH. Atributo contrato_ativo=false, sessões encerradas e conta em quarentena.',
          };
          await db.query(
            `UPDATE identities
                SET status = 'Suspenso', valid_until = current_date, risk = $2,
                    ai_recommendation = $3, ai_reason = $4, decision = 'Pendente',
                    decision_deadline = 'Imediato', decision_justification = NULL,
                    decision_evidence = NULL, decision_at = NULL
              WHERE id = $1`,
            [identity.id, assessment.risk, assessment.recommendation, assessment.reason],
          );
          message =
            'Evento Fim de Contrato aplicado: contrato encerrado, conta suspensa e encaminhada para revogação.';
        } else if (body.type === 'mudanca_funcao') {
          assessment = {
            recommendation: 'Reduzir',
            risk: 'Alto',
            reason:
              'Mudança de função detectada no fornecedor. Campanha extraordinária de recertificação aberta para evitar acúmulo de privilégios.',
          };
          await db.query(
            `UPDATE identities
                SET status = 'Suspenso', risk = $2, ai_recommendation = $3, ai_reason = $4,
                    decision = 'Pendente', decision_deadline = '48 horas'
              WHERE id = $1`,
            [identity.id, assessment.risk, assessment.recommendation, assessment.reason],
          );
          message =
            'Evento Mudança de Função aplicado: acesso suspenso e recertificação extraordinária aberta (SLA 48h).';
        } else {
          assessment = {
            recommendation: 'Revogar',
            risk: 'Alto',
            reason:
              'Inatividade superior a 30 dias detectada pela telemetria. Suspensão preventiva e notificação do proprietário.',
          };
          await db.query(
            `UPDATE identities
                SET status = 'Suspenso', last_login_at = now() - interval '45 days',
                    risk = $2, ai_recommendation = $3, ai_reason = $4,
                    decision = 'Pendente', decision_deadline = 'Imediato'
              WHERE id = $1`,
            [identity.id, assessment.risk, assessment.recommendation, assessment.reason],
          );
          message =
            'Evento Inatividade aplicado: último login retrocedido, conta suspensa preventivamente e risco elevado.';
        }

        await appendAudit(
          {
            eventType: 'LIFECYCLE_EVENT',
            identityId: identity.id,
            identityLabel: identity.name,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: `Evento de Ciclo de Vida: ${body.type}`,
            justification: message,
            evidence: `LIFECYCLE-${body.type.toUpperCase()}`,
            payload: {
              event: body.type,
              assessment,
              connector: 'erp-rh',
              mode: 'dry-run',
            },
          },
          db,
        );

        const updated = await db.query(
          `SELECT ${IDENTITY_COLUMNS} ${IDENTITY_FROM} WHERE i.id = $1`,
          [identity.id],
        );
        return { identity: updated.rows[0], message };
      });

      return { ok: true, message: result.message, identity: mapIdentity(result.identity) };
    },
  );

  // ---------------------------------------------------------------- auditoria
  app.get(
    '/api/orphans/scan',
    { preHandler: [authenticate, requireRole('ADMIN', 'AUDITOR', 'CISO')] },
    async () => ({ orphans: await findOrphans({ query }) }),
  );

  app.post(
    '/api/orphans/scan',
    { preHandler: [authenticate, requireRole('ADMIN', 'AUDITOR', 'CISO')] },
    async (request) => {
      const result = await withTransaction(async (db) => {
        const orphans = await findOrphans(db);
        await appendAudit(
          {
            eventType: 'ORPHAN_SCAN',
            identityLabel: 'Sistema IAM',
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: 'Varredura de Acessos Órfãos',
            justification: `Identificados ${orphans.length} desvio(s) entre a base de contratos/telemetria e contas ativas.`,
            evidence: `SCAN-ORPHAN-${todayIso()}`,
            payload: { orphanIds: orphans.map((orphan) => orphan.id), count: orphans.length },
          },
          db,
        );
        return orphans;
      });
      return { orphans: result };
    },
  );

  app.post(
    '/api/sla/simulate',
    { preHandler: [authenticate, requireRole('ADMIN', 'AUDITOR', 'CISO')] },
    async (request) => {
      const result = await withTransaction(async (db) => {
        const pending = await db.query(
          `SELECT id, name FROM identities
            WHERE decision = 'Pendente' AND status <> 'Revogado'
            ORDER BY id`,
        );
        const ids = pending.rows.map((row) => row.id);
        if (ids.length) {
          await db.query(
            `UPDATE identities SET status = 'Suspenso'
              WHERE id = ANY($1::text[]) AND status = 'Ativo'`,
            [ids],
          );
        }
        await appendAudit(
          {
            eventType: 'SLA_ESCALATION',
            identityLabel: `${ids.length} Contas Pendentes`,
            actorId: request.user.id,
            actorLabel: writerName(request.user),
            action: 'Escalonamento SLA D+7',
            justification:
              'Aprovação atrasada pelo gestor; aplicada suspensão preventiva e escalonamento para o CISO.',
            evidence: `SLA-ESC-${todayIso()}`,
            payload: {
              pendingIds: ids,
              count: ids.length,
              connector: 'beyondtrust-pam',
              mode: 'dry-run',
            },
          },
          db,
        );
        return { count: ids.length, names: pending.rows.map((row) => row.name) };
      });

      return {
        ok: true,
        count: result.count,
        names: result.names,
        message: `${result.count} conta(s) sem revisão no prazo tiveram privilégios suspensos temporariamente e foram escalonadas para o CISO.`,
      };
    },
  );

  app.get('/api/audit', { preHandler: [authenticate] }, async (request) => {
    const limit = Math.min(Number(request.query?.limit) || 400, 2000);
    const rows = await query('SELECT * FROM audit_log ORDER BY id DESC LIMIT $1', [limit]);
    return { logs: rows.rows.map(mapAudit) };
  });

  app.get('/api/audit/verify', { preHandler: [authenticate] }, async (request) => {
    const result = await verifyAuditChain();
    await appendAudit({
      eventType: 'AUDIT_VERIFIED',
      identityLabel: 'Trilha de Auditoria',
      actorId: request.user.id,
      actorLabel: writerName(request.user),
      action: result.valid ? 'Verificação de Integridade: OK' : 'Verificação de Integridade: FALHA',
      justification: result.valid
        ? `Cadeia de hashes verificada em ${result.checked} registro(s).`
        : `Divergência detectada no registro ${result.brokenAt}.`,
      evidence: `CHAIN-${todayIso()}`,
      payload: { checked: result.checked, total: result.total, brokenAt: result.brokenAt },
    }).catch(() => {});
    return result;
  });

  app.get('/api/audit/export.csv', { preHandler: [authenticate] }, async (request, reply) => {
    const rows = await query('SELECT * FROM audit_log ORDER BY id ASC');
    const header = [
      'ID',
      'DataHoraUTC',
      'Evento',
      'Identidade',
      'Acao',
      'Ator',
      'Justificativa',
      'Evidencia',
      'HashAnterior',
      'Hash',
    ];
    const lines = rows.rows.map((row) =>
      [
        row.id,
        new Date(row.event_time).toISOString(),
        row.event_type,
        row.identity_label || '',
        row.action,
        row.actor_label,
        row.justification || '',
        row.evidence || '',
        row.prev_hash || '',
        row.hash,
      ]
        .map(csvEscape)
        .join(','),
    );
    const csv = `\uFEFF${header.map(csvEscape).join(',')}\n${lines.join('\n')}\n`;
    reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header(
        'Content-Disposition',
        `attachment; filename="minijohnson_auditoria_${todayIso()}.csv"`,
      );
    return csv;
  });

  // A rota de estado já entrega tudo; este endpoint existe para scripts e smoke tests.
  app.get('/api/identities', { preHandler: [authenticate] }, async () => ({
    identities: await identitiesFor(),
  }));

  app.get('/api/audit/export', { preHandler: [authenticate] }, async (request, reply) => {
    return reply.redirect('/api/audit/export.csv');
  });
}
