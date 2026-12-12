import cron from 'node-cron';
import { withTransaction } from './db.js';
import { appendAudit } from './audit.js';
import { pruneSessions } from './auth.js';
import { todayIso } from './utils.js';

const tasks = [];

function schedule(expression, label, handler) {
  const task = cron.schedule(
    expression,
    async () => {
      try {
        await handler();
      } catch (error) {
        console.error(`[jobs] falha em ${label}:`, error.message);
      }
    },
    { timezone: 'America/Sao_Paulo' },
  );
  tasks.push(task);
}

async function expireIdentities() {
  await withTransaction(async (db) => {
    const expired = await db.query(
      `UPDATE identities
          SET status = 'Suspenso'
        WHERE status = 'Ativo' AND valid_until IS NOT NULL AND valid_until < current_date
        RETURNING id, name, valid_until`,
    );
    if (expired.rows.length === 0) return;

    await appendAudit(
      {
        eventType: 'TTL_EXPIRED',
        identityLabel: `${expired.rows.length} Identidades`,
        actorLabel: 'Job TTL (Sistema)',
        action: 'Expiração Automática de TTL',
        justification: `TTL vencido em ${expired.rows.length} identidade(s); suspensão automática aplicada.`,
        evidence: `JOB-TTL-${todayIso()}`,
        payload: { identities: expired.rows },
      },
      db,
    );
  });
}

async function scanOrphans() {
  await withTransaction(async (db) => {
    const orphans = await db.query(
      `SELECT i.id, i.name, v.name AS vendor
         FROM identities i
         LEFT JOIN vendors v ON v.id = i.vendor_id
         LEFT JOIN contracts c ON c.id = i.contract_id
        WHERE i.status = 'Ativo'
          AND (
            c.status = 'Encerrado' OR c.ends_on < current_date
            OR (i.last_login_at IS NOT NULL AND i.last_login_at < now() - interval '30 days')
          )`,
    );

    await appendAudit(
      {
        eventType: 'ORPHAN_SCAN_SCHEDULED',
        identityLabel: 'Sistema IAM',
        actorLabel: 'Agente Auditoria (Sistema)',
        action: 'Varredura Agendada de Acessos Órfãos',
        justification: `Varredura diária identificou ${orphans.rows.length} acesso(s) órfão(s) ativo(s).`,
        evidence: `CRON-ORPHAN-${todayIso()}`,
        payload: { orphanIds: orphans.rows.map((row) => row.id), count: orphans.rows.length },
      },
      db,
    );
  });
}

async function enforceSla() {
  await withTransaction(async (db) => {
    const campaign = await db.query(
      `SELECT * FROM campaigns WHERE status = 'Em andamento' ORDER BY starts_on DESC LIMIT 1`,
    );
    const current = campaign.rows[0];
    if (!current) return;
    if (new Date(`${String(current.d7_on).slice(0, 10)}T23:59:59-03:00`).getTime() > Date.now()) {
      return;
    }

    const pending = await db.query(
      `SELECT id, name FROM identities
        WHERE campaign_id = $1 AND decision = 'Pendente' AND status = 'Ativo'`,
      [current.id],
    );
    if (pending.rows.length === 0) return;

    await db.query(
      `UPDATE identities SET status = 'Suspenso' WHERE id = ANY($1::text[])`,
      [pending.rows.map((row) => row.id)],
    );
    await appendAudit(
      {
        eventType: 'SLA_ESCALATION_SCHEDULED',
        identityLabel: `${pending.rows.length} Contas Pendentes`,
        actorLabel: 'Workflow Jira + PAM (Sistema)',
        action: 'Escalonamento SLA D+7 (Agendado)',
        justification:
          'Aprovação atrasada além de D+7; suspensão preventiva e escalonamento automáticos.',
        evidence: `CRON-SLA-${todayIso()}`,
        payload: { campaignId: current.id, pendingIds: pending.rows.map((row) => row.id) },
      },
      db,
    );
  });
}

export function startJobs(app) {
  schedule('0 6 * * *', 'expiração de TTL', expireIdentities);
  schedule('15 6 * * *', 'varredura de órfãos', scanOrphans);
  schedule('30 6 * * *', 'SLA D+7', enforceSla);
  schedule('45 6 * * *', 'poda de sessões e desafios', pruneSessions);
  app.log.info('jobs agendados: TTL 06:00, órfãos 06:15, SLA 06:30 (America/Sao_Paulo)');
}

export function stopJobs() {
  while (tasks.length) {
    const task = tasks.pop();
    task?.stop();
  }
}
