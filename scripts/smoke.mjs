import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { authenticator } from 'otplib';

const BASE = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3000';
const PASSWORD = process.env.DEMO_PASSWORD || 'MiniJohnson#2026';
const LEGACY_TOTP_SECRET = process.env.DEMO_TOTP_SECRET || '';

const results = [];
let failures = 0;
let totpSecrets = null;

function cookieHeader(response) {
  return (response.headers.getSetCookie?.() ?? [])
    .map((value) => value.split(';')[0])
    .filter((value) => value && !value.endsWith('='))
    .join('; ');
}

async function loadTotpSecrets() {
  if (totpSecrets) return totpSecrets;

  if (process.env.SMOKE_TOTP_SECRETS) {
    totpSecrets = JSON.parse(process.env.SMOKE_TOTP_SECRETS);
    return totpSecrets;
  }

  if (process.env.SETUP_TOKEN) {
    const response = await fetch(
      `${BASE}/api/setup?token=${encodeURIComponent(process.env.SETUP_TOKEN)}`,
    );
    if (response.ok) {
      const data = await response.json();
      totpSecrets = Object.fromEntries(data.accounts.map((account) => [account.email, account.secret]));
      return totpSecrets;
    }
  }

  try {
    const file = path.resolve(process.cwd(), 'demo', 'setup.json');
    const data = JSON.parse(await readFile(file, 'utf8'));
    totpSecrets = Object.fromEntries(
      (data.accounts || []).map((account) => [account.email, account.totpSecret]),
    );
    return totpSecrets;
  } catch {
    // Sem arquivo local: usa o fallback legado, se existir.
  }

  totpSecrets = {};
  return totpSecrets;
}

function totpSecretFor(email) {
  return totpSecrets?.[email] || LEGACY_TOTP_SECRET;
}

function ok(label, extra = '') {
  results.push(`  ✓ ${label}${extra ? ` — ${extra}` : ''}`);
}

function fail(label, error) {
  failures += 1;
  results.push(`  ✗ ${label} — ${error.message}`);
}

async function step(label, fn) {
  try {
    const value = await fn();
    ok(label, typeof value === 'string' ? value : '');
    return value;
  } catch (error) {
    fail(label, error);
    console.error(`FALHA: ${label}\n`, error);
    return null;
  }
}

class Session {
  constructor(email) {
    this.email = email;
    this.cookie = '';
    this.user = null;
  }

  async login() {
    const secret = totpSecretFor(this.email);
    if (!secret) {
      throw new Error(
        `segredo TOTP não encontrado para ${this.email}; rode a seed ou defina SETUP_TOKEN/SMOKE_TOTP_SECRETS`,
      );
    }

    const start = await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: BASE },
      body: JSON.stringify({ email: this.email, password: PASSWORD }),
    });
    const startData = await start.json();
    if (!start.ok) {
      throw new Error(`login ${this.email}: ${start.status} ${startData.error}`);
    }
    if (startData.status === 'enrollment_required') {
      throw new Error(`login ${this.email}: conta exige enrolment de TOTP`);
    }

    const challengeCookie = cookieHeader(start);
    const token = authenticator.generate(secret);
    const verify = await fetch(`${BASE}/api/auth/login/totp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: BASE,
        Cookie: challengeCookie,
      },
      body: JSON.stringify({ token }),
    });
    const data = await verify.json();
    if (!verify.ok) {
      throw new Error(`login ${this.email}: ${verify.status} ${data.error}`);
    }

    this.cookie = cookieHeader(verify);
    this.user = data.user;
    return data.user;
  }

  async fetch(path, options = {}) {
    const response = await fetch(`${BASE}${path}`, {
      ...options,
      headers: {
        Cookie: this.cookie,
        Origin: BASE,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
    const type = response.headers.get('content-type') || '';
    const data = type.includes('json') ? await response.json() : await response.text();
    return { response, data };
  }

  async get(path) {
    const { response, data } = await this.fetch(path);
    if (!response.ok) throw new Error(`GET ${path} -> ${response.status}: ${data.error || data}`);
    return data;
  }

  async post(path, body) {
    const { response, data } = await this.fetch(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
    if (!response.ok) {
      const error = new Error(`POST ${path} -> ${response.status}: ${data.error || data}`);
      error.status = response.status;
      error.data = data;
      throw error;
    }
    return data;
  }

  async postExpectError(path, body, status) {
    const { response, data } = await this.fetch(path, { method: 'POST', body: JSON.stringify(body ?? {}) });
    assert.equal(response.status, status, `esperava ${status}, recebeu ${response.status} (${data.error})`);
    return data;
  }
}

console.log(`\nMiniJohnson IAM Guard — smoke test em ${BASE}\n`);

const admin = new Session('admin@minijohnson.local');
const sponsor = new Session('clebson@minijohnson.local');
const approver = new Session('mariana.costa@minijohnson.local');
const ciso = new Session('carlos.silva@minijohnson.local');
const auditor = new Session('helena.souza@minijohnson.local');

await step('healthcheck', async () => {
  const { response, data } = await admin.fetch('/healthz');
  assert.equal(response.status, 200);
  assert.equal(data.ok, true);
});

await step('login dos 5 perfis com TOTP individual', async () => {
  await loadTotpSecrets();
  for (const session of [admin, sponsor, approver, ciso, auditor]) await session.login();
  return `${admin.user.role}, ${sponsor.user.role}, ${approver.user.role}, ${ciso.user.role}, ${auditor.user.role}`;
});

let state;
await step('GET /api/state traz dados persistidos', async () => {
  state = await admin.get('/api/state');
  assert.equal(state.identities.length >= 7, true);
  assert.equal(state.auditLogs.length >= 3, true);
  assert.equal(state.campaign.id, 'CAMP-Q4-2026');
  return `${state.identities.length} identidades, ${state.auditLogs.length} logs, ${state.requests.length} solicitações`;
});

await step('SPA e assets locais sem CDN', async () => {
  const index = await fetch(`${BASE}/`);
  const html = await index.text();
  assert.equal(index.status, 200);
  assert.equal(html.includes('cdn.tailwindcss.com'), false);
  assert.equal(html.includes('/vendor/chart.umd.js'), true);
  const login = await fetch(`${BASE}/login.html`);
  assert.equal(login.status, 200);
});

const mariana = state.users.find((user) => user.email === 'mariana.costa@minijohnson.local');
const techNova = state.vendors.find((vendor) => vendor.name === 'TechNova Consultoria');
const jiraSystem = state.systems.find((system) => system.name === 'Jira Service Management');
const pamSystem = state.systems.find((system) => system.name === 'BeyondTrust PAM (Banco PRD)');

let createdRequest;
await step('SPONSOR cria solicitação normal', async () => {
  const data = await sponsor.post('/api/requests', {
    identityName: `Smoke Normal ${Date.now()}`,
    vendorId: techNova.id,
    systemId: jiraSystem.id,
    permission: 'Agente N2 (filas de atendimento)',
    justification: 'Teste automatizado do fluxo de solicitação e aprovação.',
    contractEndDate: '2027-06-30',
    ownerId: mariana.id,
  });
  createdRequest = data.request;
  assert.equal(createdRequest.status, 'Pendente');
  return createdRequest.ticket;
});

await step('SoD: solicitante não pode aprovar a própria solicitação', async () => {
  await sponsor.postExpectError(`/api/requests/${createdRequest.id}/approve`, { justification: 'Tentativa indevida.' }, 403);
});

await step('OWNER aprova e identidade é provisionada com TTL', async () => {
  const before = await admin.get('/api/state');
  const result = await approver.post(`/api/requests/${createdRequest.id}/approve`, {
    justification: 'Aprovado no smoke test com escopo mínimo e contrato vigente.',
  });
  assert.equal(result.fullyApproved, true);
  assert.equal(result.identityId?.startsWith('ID-'), true);
  const after = await admin.get('/api/state');
  assert.equal(after.identities.length, before.identities.length + 1);
  const identity = after.identities.find((item) => item.id === result.identityId);
  assert.equal(identity.status, 'Ativo');
  assert.equal(Boolean(identity.validUntil), true);
  return `${result.identityId} até ${identity.validUntil}`;
});

let privilegedRequest;
await step('SPONSOR cria solicitação privilegiada', async () => {
  const data = await sponsor.post('/api/requests', {
    identityName: `Smoke Privilegiado ${Date.now()}`,
    vendorId: techNova.id,
    systemId: pamSystem.id,
    permission: 'Admin Temporário DB (JIT)',
    justification: 'Teste de dupla aprovação para acesso privilegiado via PAM.',
    contractEndDate: '2027-03-15',
    ownerId: mariana.id,
  });
  privilegedRequest = data.request;
  assert.equal(privilegedRequest.privileged, true);
  return privilegedRequest.ticket;
});

await step('privilégio exige CISO após aprovação do owner', async () => {
  const first = await approver.post(`/api/requests/${privilegedRequest.id}/approve`, {
    justification: 'Owner aprova a janela e o escopo; aguardando CISO.',
  });
  assert.equal(first.fullyApproved, false);
  assert.equal(first.awaitingCiso, true);

  const final = await ciso.post(`/api/requests/${privilegedRequest.id}/approve`, {
    justification: 'CISO aprova o acesso privilegiado com sessão gravada e TTL.',
  });
  assert.equal(final.fullyApproved, true);
  return final.identityId;
});

await step('aprovação comum não exige CISO', async () => {
  const data = await sponsor.post('/api/requests', {
    identityName: `Smoke Simples ${Date.now()}`,
    vendorId: techNova.id,
    systemId: jiraSystem.id,
    permission: 'Leitura de filas',
    justification: 'Fluxo simples para confirmar que o CISO não é exigido.',
    contractEndDate: '2027-06-30',
    ownerId: mariana.id,
  });
  const approved = await approver.post(`/api/requests/${data.request.id}/approve`, {
    justification: 'Aprovação simples de menor privilégio.',
  });
  assert.equal(approved.fullyApproved, true);
  return approved.identityId;
});

await step('APPROVER não decide identidade de outro proprietário', async () => {
  await approver.postExpectError('/api/identities/ID-003/decision', {
    action: 'Revogar',
    deadline: 'Imediato',
    justification: 'Tentativa de decisão fora do escopo do proprietário.',
    evidence: 'SMOKE-NEGADO',
  }, 403);
});

await step('decisão Reduzir altera a permissão e o estado', async () => {
  const result = await ciso.post('/api/identities/ID-002/decision', {
    action: 'Reduzir',
    deadline: '90 dias (smoke)',
    justification: 'Uso apenas em QA; remover privilégio administrativo de produção.',
    evidence: 'SMOKE-REDUZIR-2026',
  });
  assert.equal(result.identity.decision, 'Reduzir');
  assert.match(result.identity.permission, /Operador/i);
  return result.identity.permission;
});

await step('CISO renova acesso privilegiado', async () => {
  const result = await ciso.post('/api/identities/ID-001/decision', {
    action: 'Manter',
    deadline: '90 dias (smoke)',
    justification: 'Sessões gravadas sem anomalia; renovação aprovada pelo CISO.',
    evidence: 'SMOKE-CISO-2026',
  });
  assert.equal(result.identity.decision, 'Manter');
  return result.identity.status;
});

await step('varredura de órfãos detecta contratos encerrados/inatividade', async () => {
  const result = await auditor.post('/api/orphans/scan', {});
  assert.equal(result.orphans.length >= 2, true);
  return result.orphans.map((item) => item.id).join(', ');
});

await step('ABAC nega contrato encerrado e permite cenário válido', async () => {
  const denied = await auditor.post('/api/abac/evaluate', {
    contractActive: false,
    mfaValid: true,
    ttlValid: true,
    pamAccess: true,
  });
  assert.equal(denied.tone, 'rose');
  const allowed = await auditor.post('/api/abac/evaluate', {
    contractActive: true,
    mfaValid: true,
    ttlValid: true,
    pamAccess: true,
  });
  assert.equal(allowed.tone, 'emerald');
  return `${denied.decision} / ${allowed.decision}`;
});

await step('evento de ciclo de vida altera o contrato e o status', async () => {
  const result = await admin.post('/api/lifecycle/events', {
    type: 'fim_contrato',
    identityId: 'ID-005',
  });
  assert.equal(result.identity.contractStatus.startsWith('Encerrado'), true);
  assert.equal(result.identity.status, 'Suspenso');
  return result.identity.contractStatus;
});

await step('SLA D+7 suspende pendentes e audita', async () => {
  const result = await auditor.post('/api/sla/simulate', {});
  assert.equal(result.count >= 1, true);
  return `${result.count} contas`;
});

await step('triagem XAI de baixo risco', async () => {
  const result = await admin.post('/api/campaigns/CAMP-Q4-2026/triage', {});
  assert.equal(typeof result.count, 'number');
  return `${result.count} contas`;
});

await step('verificação da cadeia de auditoria', async () => {
  const result = await auditor.get('/api/audit/verify');
  assert.equal(result.valid, true);
  assert.equal(result.checked >= 10, true);
  return `${result.checked} registros íntegros`;
});

await step('exportação CSV com hash chain', async () => {
  const { response, data } = await auditor.fetch('/api/audit/export.csv');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /text\/csv/);
  assert.equal(String(data).includes('HashAnterior'), true);
  return `${String(data).split('\n').length - 1} linhas`;
});

await step('logout invalida a sessão', async () => {
  await auditor.post('/api/auth/logout', {});
  const { response } = await auditor.fetch('/api/state');
  assert.equal(response.status, 401);
});

console.log(results.join('\n'));
console.log(`\n${failures === 0 ? 'SMOKE OK' : `SMOKE COM ${failures} FALHA(S)`}\n`);
if (failures > 0) process.exit(1);
