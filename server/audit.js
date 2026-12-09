import { withTransaction } from './db.js';
import { sha256, stableStringify } from './utils.js';

const ADVISORY_LOCK = 'minijohnson.audit_log';

/**
 * Insere um evento na trilha append-only. O hash cobre o evento canônico e o
 * hash anterior, formando uma cadeia verificável. Deve ser executado dentro de
 * uma transação (com ou sem client explícito).
 */
export async function appendAudit(entry, client = null) {
  const run = async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [ADVISORY_LOCK]);
    const previous = await db.query(
      'SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1',
    );
    const prevHash = previous.rows[0]?.hash ?? 'GENESIS';
    const eventTime = entry.eventTime ? new Date(entry.eventTime) : new Date();

    const payload = {
      eventTime: eventTime.toISOString(),
      eventType: entry.eventType,
      identityId: entry.identityId ?? null,
      identityLabel: entry.identityLabel ?? null,
      actorId: entry.actorId ?? null,
      actorLabel: entry.actorLabel,
      action: entry.action,
      justification: entry.justification ?? '',
      evidence: entry.evidence ?? '',
      payload: entry.payload ?? {},
      prevHash,
    };

    const hash = sha256(stableStringify(payload));

    await db.query(
      `INSERT INTO audit_log
        (event_time, event_type, identity_id, identity_label, actor_id, actor_label,
         action, justification, evidence, payload, prev_hash, hash)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12)`,
      [
        eventTime,
        entry.eventType,
        entry.identityId ?? null,
        entry.identityLabel ?? null,
        entry.actorId ?? null,
        entry.actorLabel,
        entry.action,
        entry.justification ?? '',
        entry.evidence ?? '',
        JSON.stringify(entry.payload ?? {}),
        prevHash,
        hash,
      ],
    );

    return hash;
  };

  if (client) return run(client);
  return withTransaction(run);
}

/**
 * Recalcula a cadeia inteira e compara com os hashes persistidos.
 */
export async function verifyAuditChain(client = null) {
  const query = (text) => (client ? client.query(text) : withTransaction((db) => db.query(text)));
  const result = await query(
    `SELECT id, event_time, event_type, identity_id, identity_label, actor_id,
            actor_label, action, justification, evidence, payload, prev_hash, hash
       FROM audit_log ORDER BY id ASC`,
  );

  let previous = 'GENESIS';
  let checked = 0;

  for (const row of result.rows) {
    const payload = {
      eventTime: new Date(row.event_time).toISOString(),
      eventType: row.event_type,
      identityId: row.identity_id ?? null,
      identityLabel: row.identity_label ?? null,
      actorId: row.actor_id ?? null,
      actorLabel: row.actor_label,
      action: row.action,
      justification: row.justification ?? '',
      evidence: row.evidence ?? '',
      payload: row.payload ?? {},
      prevHash: previous,
    };
    const expected = sha256(stableStringify(payload));

    if (row.prev_hash !== previous || row.hash !== expected) {
      return {
        valid: false,
        checked,
        total: result.rows.length,
        brokenAt: String(row.id),
        head: null,
      };
    }

    previous = row.hash;
    checked += 1;
  }

  return {
    valid: true,
    checked,
    total: result.rows.length,
    brokenAt: null,
    head: result.rows.length ? previous : 'GENESIS',
  };
}
