import crypto from 'node:crypto';

export function nowIso() {
  return new Date().toISOString();
}

export function addDays(date, days) {
  return new Date(date.getTime() + days * 86_400_000);
}

export function daysAgo(days) {
  return new Date(Date.now() - Number(days) * 86_400_000);
}

export function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIso(dateValue, days) {
  const base = dateValue ? new Date(`${String(dateValue).slice(0, 10)}T12:00:00Z`) : new Date();
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function daysSince(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return Math.floor((Date.now() - date.getTime()) / 86_400_000);
}

export function isPastDate(value) {
  if (!value) return false;
  const date = new Date(`${String(value).slice(0, 10)}T23:59:59-03:00`);
  return date.getTime() < Date.now();
}

export function formatDateBr(value) {
  if (!value) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) {
    const [year, month, day] = String(value).split('-');
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeBr(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

export function relativeLogin(value, isNhi = false) {
  if (!value) return 'Nunca';
  const days = daysSince(value);
  if (days === null) return 'Nunca';
  if (days <= 0) {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
    if (isNhi) return minutes <= 5 ? 'Há 5 min (automatizado)' : `Há ${minutes} min (automatizado)`;
    return 'Hoje';
  }
  if (days === 1) return 'Há 1 dia';
  return `Há ${days} dias`;
}

export function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

export function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function isPrivilegedPermission(permission = '') {
  return /admin|root|global|privilegiad|superuser/i.test(permission);
}

export function reducedPermission(permission = '') {
  if (/admin\s+financeiro/i.test(permission)) return 'Operador Financeiro (somente leitura)';
  if (/admin/i.test(permission)) return 'Operador (sem privilégios administrativos)';
  if (/leitura\/escrita|escrita/i.test(permission)) return 'Leitura restrita';
  return `${permission} (escopo reduzido)`;
}

export function roleLabel(role) {
  return (
    {
      ADMIN: 'Administrador IAM',
      SPONSOR: 'Sponsor / Solicitante',
      THIRD_PARTY: 'Terceirizado',
      IAM_ANALYST: 'Analista IAM / ABAC',
      APPROVER: 'Gerente Aprovador',
      AUDITOR: 'Auditor de Segurança',
      CISO: 'CISO / Segurança',
    }[role] || role
  );
}

export function writerName(user) {
  if (!user) return 'Sistema';
  return `${user.name}${user.title ? ` (${user.title})` : ''}`;
}

export function maskEmail(email) {
  const value = String(email ?? '');
  const at = value.indexOf('@');
  if (at <= 0) return 'conta protegida';
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    roleLabel: roleLabel(row.role),
    title: row.title || roleLabel(row.role),
    totpEnabled: row.totp_enabled,
  };
}

export function mapAudit(row) {
  return {
    id: String(row.id),
    timestamp: formatDateTimeBr(row.event_time),
    identity: row.identity_label || '—',
    action: row.action,
    actor: row.actor_label,
    justification: row.justification || '',
    evidence: row.evidence || '',
    hash: row.hash,
    prevHash: row.prev_hash || '',
  };
}

export function mapIdentity(row) {
  const contractStatus = row.contract_status === 'Encerrado' || (row.contract_ends_on && isPastDate(row.contract_ends_on))
    ? `Encerrado em ${formatDateBr(row.contract_ends_on)}`
    : `Ativo (até ${formatDateBr(row.contract_ends_on)})`;

  return {
    id: row.id,
    code: row.code,
    name: row.name,
    vendor: row.vendor_name || '—',
    type: row.type,
    system: row.system_name || '—',
    permission: row.permission,
    previousPermission: row.previous_permission || '',
    controls: row.controls || '',
    owner: row.owner_name ? `${row.owner_name}${row.owner_title ? ` (${row.owner_title})` : ''}` : '—',
    ownerId: row.owner_id,
    contractId: row.contract_id,
    contractStatus,
    lastLogin: relativeLogin(row.last_login_at, row.is_nhi),
    mfa: row.mfa,
    pamJit: row.pam_jit,
    isNhi: row.is_nhi,
    risk: row.risk,
    aiRecommendation: row.ai_recommendation,
    aiReason: row.ai_reason,
    decision: row.decision,
    deadline: row.decision_deadline || 'Pendente',
    justification: row.decision_justification || '',
    evidence: row.decision_evidence || '',
    status: row.status,
    validUntil: row.valid_until,
    validFrom: row.valid_from,
    campaignId: row.campaign_id,
    lastLoginAt: row.last_login_at,
  };
}

export function mapRequest(row) {
  return {
    id: row.id,
    ticket: row.ticket,
    requester: row.requester_name || '—',
    requesterId: row.requester_id,
    identityName: row.identity_name,
    vendor: row.vendor_name || '—',
    vendorId: row.vendor_id,
    system: row.system_name || '—',
    systemId: row.system_id,
    owner: row.owner_name || '—',
    ownerId: row.owner_id,
    type: row.type,
    permission: row.permission,
    justification: row.justification,
    contractEndDate: row.contract_end_date,
    contractEndDateLabel: formatDateBr(row.contract_end_date),
    status: row.status,
    privileged: row.privileged,
    createdAt: row.created_at,
    approvals: row.approvals || [],
  };
}

export function csvEscape(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

export function httpError(statusCode, message, code = 'ERROR') {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}
