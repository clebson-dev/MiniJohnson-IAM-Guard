import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { pool, withTransaction } from './db.js';
import { appendAudit } from './audit.js';
import {
  encryptTotpSecret,
  generateTotpSecret,
  hashPassword,
  normalizeEmail,
  totpProvisioningUri,
} from './auth.js';
import { daysAgo, httpError } from './utils.js';

const DEMO_PASSWORD = config.demoPassword;
const FORCE = process.env.FORCE_SEED === 'true';
const ALLOW_DESTRUCTIVE =
  config.nodeEnv !== 'production' || process.env.ALLOW_DESTRUCTIVE_SEED === 'true';
const TOTP_MODE =
  process.env.SEED_TOTP_MODE || (config.nodeEnv === 'production' ? 'pending' : 'individual');

if (!['pending', 'individual'].includes(TOTP_MODE)) {
  throw new Error('SEED_TOTP_MODE deve ser "pending" ou "individual".');
}

const PENDING_ENROLLMENT = TOTP_MODE === 'pending';

const USERS = [
  {
    key: 'admin',
    name: 'Ana Ribeiro',
    email: 'admin@minijohnson.local',
    role: 'ADMIN',
    title: 'Administradora da Plataforma',
  },
  {
    key: 'sponsor',
    name: 'Clebson Johnson',
    email: 'clebson@minijohnson.local',
    role: 'SPONSOR',
    title: 'Sponsor / Solicitante',
  },
  {
    key: 'mariana',
    name: 'Mariana Costa',
    email: 'mariana.costa@minijohnson.local',
    role: 'APPROVER',
    title: 'Gerente de TI',
  },
  {
    key: 'roberto',
    name: 'Roberto Almeida',
    email: 'roberto.almeida@minijohnson.local',
    role: 'APPROVER',
    title: 'Coordenador de Facilities',
  },
  {
    key: 'fernanda',
    name: 'Fernanda Lima',
    email: 'fernanda.lima@minijohnson.local',
    role: 'APPROVER',
    title: 'Líder de Service Desk',
  },
  {
    key: 'ciso',
    name: 'Carlos Silva',
    email: 'carlos.silva@minijohnson.local',
    role: 'CISO',
    title: 'CISO / Segurança da Informação',
  },
  {
    key: 'auditor',
    name: 'Helena Souza',
    email: 'helena.souza@minijohnson.local',
    role: 'AUDITOR',
    title: 'Auditora de Segurança',
  },
  {
    key: 'analyst',
    name: 'Rafael Mendes',
    email: 'rafael.mendes@minijohnson.local',
    role: 'IAM_ANALYST',
    title: 'Analista IAM / ABAC',
  },
];

const VENDORS = [
  { key: 'technova', name: 'TechNova Consultoria', type: 'Consultoria de TI & Cloud' },
  { key: 'climafrio', name: 'ClimaFrio Engenharia', type: 'Manutenção Predial & IoT' },
  { key: 'helpdesk', name: 'HelpDesk Pro', type: 'Suporte Técnico & Service Desk' },
  { key: 'cyberaudit', name: 'CyberAudit Partners', type: 'Consultoria de TI & Cloud' },
];

const SYSTEMS = [
  {
    key: 'pam',
    name: 'BeyondTrust PAM (Banco PRD)',
    criticality: 'Crítica',
    owner: 'mariana',
    description: 'Sessões privilegiadas com gravação e aprovação JIT.',
  },
  {
    key: 'erp',
    name: 'ERP SAP S/4HANA',
    criticality: 'Crítica',
    owner: 'roberto',
    description: 'Sistema financeiro e de suprimentos.',
  },
  {
    key: 'bms',
    name: 'Sistema Predial BMS/SCADA',
    criticality: 'Alta',
    owner: 'roberto',
    description: 'Controle predial, HVAC e sensores IoT.',
  },
  {
    key: 'iot',
    name: 'Gateway IoT / API Interna',
    criticality: 'Alta',
    owner: 'roberto',
    description: 'Ingestão de telemetria dos sensores.',
  },
  {
    key: 'jira',
    name: 'Jira Service Management',
    criticality: 'Média',
    owner: 'fernanda',
    description: 'Filas de atendimento N1/N2.',
  },
  {
    key: 'entra',
    name: 'Microsoft Entra ID',
    criticality: 'Crítica',
    owner: 'fernanda',
    description: 'Identidade corporativa e reset de credenciais.',
  },
  {
    key: 'siem',
    name: 'BeyondTrust PAM + Logs SIEM',
    criticality: 'Crítica',
    owner: 'fernanda',
    description: 'Consulta de logs e sessões privilegiadas.',
  },
];

const CONTRACTS = [
  { key: 'c001', vendor: 'technova', code: 'CT-2026-001', starts: '2026-01-01', ends: '2027-06-30' },
  { key: 'c002', vendor: 'technova', code: 'CT-2026-002', starts: '2026-01-01', ends: '2027-03-15' },
  { key: 'c003', vendor: 'climafrio', code: 'CT-2026-003', starts: '2025-11-01', ends: '2026-11-20', status: 'Encerrado' },
  { key: 'c004', vendor: 'climafrio', code: 'CT-2026-004', starts: '2026-08-01', ends: '2027-08-30' },
  { key: 'c005', vendor: 'helpdesk', code: 'CT-2026-005', starts: '2026-01-01', ends: '2027-12-10' },
  { key: 'c006', vendor: 'helpdesk', code: 'CT-2026-006', starts: '2026-01-01', ends: '2027-12-10' },
  { key: 'c007', vendor: 'cyberaudit', code: 'CT-2026-007', starts: '2026-09-01', ends: '2026-12-01', status: 'Encerrado' },
];

const IDENTITIES = [
  {
    id: 'ID-001',
    name: 'Lucas Ferreira',
    vendor: 'technova',
    type: 'Consultoria de TI & Cloud',
    system: 'pam',
    permission: 'Admin Temporário DB (JIT)',
    owner: 'mariana',
    contract: 'c001',
    lastLogin: 2,
    mfa: true,
    pamJit: true,
    risk: 'Médio',
    recommendation: 'Manter',
    reason:
      'Contrato vigente, MFA ativo e 14 sessões gravadas sem anomalias nos últimos 30 dias.',
    deadline: '90 dias (até 04/03/2027)',
    validUntil: '2027-03-04',
  },
  {
    id: 'ID-002',
    name: 'Camila Duarte',
    vendor: 'technova',
    type: 'Consultoria de TI & Cloud',
    system: 'erp',
    permission: 'Admin Financeiro + QA',
    owner: 'mariana',
    contract: 'c002',
    lastLogin: 1,
    mfa: true,
    risk: 'Alto',
    recommendation: 'Reduzir',
    reason:
      'Possui permissão "Admin Financeiro" em produção, mas utilizou apenas módulo QA nos últimos 60 dias. Violação de Menor Privilégio.',
    deadline: '90 dias (até 15/03/2027)',
    validUntil: '2027-03-15',
  },
  {
    id: 'ID-003',
    name: 'Marcos Vinicius',
    vendor: 'climafrio',
    type: 'Manutenção Predial & IoT',
    system: 'bms',
    permission: 'Operador HVAC Unidade SP',
    owner: 'roberto',
    contract: 'c003',
    lastLogin: 18,
    mfa: true,
    risk: 'Crítico',
    recommendation: 'Revogar',
    reason:
      'Acesso Órfão detectado: contrato encerrado no ERP há 14 dias, porém conta permanece ativa.',
    deadline: 'Imediato',
    validUntil: '2027-01-31',
  },
  {
    id: 'ID-004',
    name: 'svc-iot-telemetry-sp (NHI)',
    vendor: 'climafrio',
    type: 'Manutenção Predial & IoT',
    system: 'iot',
    permission: 'API Key Leitura/Escrita',
    owner: 'roberto',
    contract: 'c004',
    lastLogin: 0.01,
    mfa: false,
    isNhi: true,
    risk: 'Médio',
    recommendation: 'Reduzir',
    reason:
      'Identidade Não-Humana (NHI) com chave sem rotação há 95 dias e permissão de escrita ampla. Recomenda-se rotacionar no BeyondTrust e restringir escopo.',
    deadline: '30 dias',
    validUntil: '2026-12-31',
  },
  {
    id: 'ID-005',
    name: 'Juliana Ribeiro',
    vendor: 'helpdesk',
    type: 'Suporte Técnico & Service Desk',
    system: 'jira',
    permission: 'Agente N1 Atendimento',
    owner: 'fernanda',
    contract: 'c005',
    lastLogin: 0.2,
    mfa: true,
    risk: 'Baixo',
    recommendation: 'Manter',
    reason: 'Uso diário consistente com a função N1, MFA validado e zero violações de SLA.',
    deadline: '90 dias (até 04/03/2027)',
    validUntil: '2027-03-04',
  },
  {
    id: 'ID-006',
    name: 'Bruno Santana',
    vendor: 'helpdesk',
    type: 'Suporte Técnico & Service Desk',
    system: 'entra',
    permission: 'Reset de Senha N1',
    owner: 'fernanda',
    contract: 'c006',
    lastLogin: 47,
    mfa: true,
    risk: 'Alto',
    recommendation: 'Revogar',
    reason:
      'Inatividade superior a 30 dias (47d sem login). Provável mudança de função interna no fornecedor.',
    deadline: 'Imediato',
    validUntil: '2027-01-31',
  },
  {
    id: 'ID-007',
    name: 'Thiago Nogueira',
    vendor: 'cyberaudit',
    type: 'Consultoria de TI & Cloud',
    system: 'siem',
    permission: 'Leitor de Logs (Auditoria)',
    owner: 'fernanda',
    contract: 'c007',
    lastLogin: 4,
    mfa: true,
    risk: 'Crítico',
    recommendation: 'Revogar',
    reason:
      'Acesso Órfão: projeto de auditoria externa concluído em 01/12/2026, mas conta ainda realizou consulta recente.',
    deadline: 'Imediato',
    validUntil: '2027-01-31',
  },
];

async function ensureCanSeed() {
  const existing = await pool.query('SELECT count(*)::int AS total FROM users');
  if (existing.rows[0].total > 0 && !FORCE) {
    console.log('[seed] banco já possui usuários; nada a fazer (use FORCE_SEED=true para recriar).');
    await pool.end();
    return false;
  }

  if (FORCE && !ALLOW_DESTRUCTIVE) {
    throw httpError(
      500,
      'FORCE_SEED em produção exige ALLOW_DESTRUCTIVE_SEED=true.',
      'DESTRUCTIVE_SEED_BLOCKED',
    );
  }

  return true;
}

async function seedDemo() {
  const userIds = {};
  const vendorIds = {};
  const systemIds = {};
  const contractIds = {};
  const totpAccounts = [];
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  await withTransaction(async (db) => {
    if (FORCE) {
      await db.query(`TRUNCATE approvals, requests, abac_evaluations, identities, systems,
        contracts, vendors, campaigns, sessions, auth_challenges, enrollment_tokens, users, audit_log, app_meta RESTART IDENTITY CASCADE`);
    }

    for (const user of USERS) {
      const totpSecret = PENDING_ENROLLMENT ? null : generateTotpSecret();
      const result = await db.query(
        `INSERT INTO users
           (name, email, password_hash, role, title, totp_secret, totp_enabled, totp_enrolled_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id`,
        [
          user.name,
          normalizeEmail(user.email),
          passwordHash,
          user.role,
          user.title,
          totpSecret ? encryptTotpSecret(totpSecret) : null,
          !PENDING_ENROLLMENT,
          PENDING_ENROLLMENT ? null : new Date(),
        ],
      );
      userIds[user.key] = result.rows[0].id;
      if (totpSecret) {
        totpAccounts.push({
          name: user.name,
          email: normalizeEmail(user.email),
          role: user.role,
          title: user.title,
          totpSecret,
          provisioningUri: totpProvisioningUri(normalizeEmail(user.email), totpSecret),
        });
      }
    }

    for (const vendor of VENDORS) {
      const result = await db.query(
        'INSERT INTO vendors (name, type, contact_email) VALUES ($1, $2, $3) RETURNING id',
        [vendor.name, vendor.type, `contato@${vendor.key}.example`],
      );
      vendorIds[vendor.key] = result.rows[0].id;
    }

    for (const system of SYSTEMS) {
      const result = await db.query(
        `INSERT INTO systems (name, description, owner_id, criticality)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [system.name, system.description, userIds[system.owner], system.criticality],
      );
      systemIds[system.key] = result.rows[0].id;
    }

    for (const contract of CONTRACTS) {
      const result = await db.query(
        `INSERT INTO contracts (vendor_id, code, starts_on, ends_on, status)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          vendorIds[contract.vendor],
          contract.code,
          contract.starts,
          contract.ends,
          contract.status ?? 'Ativo',
        ],
      );
      contractIds[contract.key] = result.rows[0].id;
    }

    await db.query(
      `INSERT INTO campaigns (id, name, quarter, starts_on, due_on, d5_on, d7_on, status)
       VALUES ('CAMP-Q4-2026', 'Campanha de Recertificação Q4/2026', '2026-Q4',
               '2026-12-04', '2026-12-19', '2026-12-09', '2026-12-11', 'Em andamento')`,
    );

    for (const identity of IDENTITIES) {
      await db.query(
        `INSERT INTO identities
          (id, code, name, vendor_id, type, system_id, permission, owner_id, contract_id,
           last_login_at, mfa, pam_jit, is_nhi, risk, ai_recommendation, ai_reason,
           decision, decision_deadline, status, valid_from, valid_until, campaign_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
                 'Pendente',$17,'Ativo','2026-12-04',$18,'CAMP-Q4-2026')`,
        [
          identity.id,
          identity.id,
          identity.name,
          vendorIds[identity.vendor],
          identity.type,
          systemIds[identity.system],
          identity.permission,
          userIds[identity.owner],
          contractIds[identity.contract],
          daysAgo(identity.lastLogin),
          identity.mfa,
          Boolean(identity.pamJit),
          Boolean(identity.isNhi),
          identity.risk,
          identity.recommendation,
          identity.reason,
          identity.deadline,
          identity.validUntil,
        ],
      );
    }

    const requests = [
      {
        id: 'REQ-2026-001',
        ticket: 'JIRA-5120',
        requester: 'sponsor',
        identityName: 'Rafael Mendes (Consultoria Alpha)',
        vendor: 'technova',
        system: 'jira',
        type: 'Consultoria de TI & Cloud',
        permission: 'Agente N2 (filas de atendimento)',
        justification: 'Reforço temporário para o go-live do ERP, com acompanhamento do Service Desk.',
        contractEnd: '2027-06-30',
        owner: 'mariana',
        privileged: false,
        status: 'Pendente',
      },
      {
        id: 'REQ-2026-002',
        ticket: 'JIRA-5121',
        requester: 'sponsor',
        identityName: 'Priscila Nunes (DBA)',
        vendor: 'technova',
        system: 'pam',
        type: 'Consultoria de TI & Cloud',
        permission: 'Admin Temporário DB (JIT)',
        justification: 'Migração do banco de produção no fim de semana; sessão gravada e janela de 4h.',
        contractEnd: '2027-03-15',
        owner: 'mariana',
        privileged: true,
        status: 'Pendente',
      },
      {
        id: 'REQ-2026-003',
        ticket: 'JIRA-5118',
        requester: 'sponsor',
        identityName: 'Juliana Ribeiro',
        vendor: 'helpdesk',
        system: 'jira',
        type: 'Suporte Técnico & Service Desk',
        permission: 'Agente N1 Atendimento',
        justification: 'Atendimento N1 nas filas de infraestrutura.',
        contractEnd: '2027-12-10',
        owner: 'fernanda',
        privileged: false,
        status: 'Provisionada',
        provisionedIdentityId: 'ID-005',
      },
    ];

    for (const request of requests) {
      await db.query(
        `INSERT INTO requests
          (id, ticket, requester_id, identity_name, vendor_id, system_id, type, permission,
           justification, contract_end_date, owner_id, privileged, status, provisioned_identity_id,
           created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$15)`,
        [
          request.id,
          request.ticket,
          userIds[request.requester],
          request.identityName,
          vendorIds[request.vendor],
          systemIds[request.system],
          request.type,
          request.permission,
          request.justification,
          request.contractEnd,
          userIds[request.owner],
          request.privileged,
          request.status,
          request.provisionedIdentityId ?? null,
          new Date('2026-12-08T10:20:00-03:00'),
        ],
      );
    }

    await db.query(
      `INSERT INTO approvals (request_id, approver_id, stage, decision, justification, created_at)
       VALUES ('REQ-2026-003', $1, 'OWNER', 'Aprovado',
               'Acesso N1 compatível com o contrato e com o escopo da fila.', $2)`,
      [userIds.fernanda, new Date('2026-12-08T10:18:00-03:00')],
    );

    const auditEvents = [
      {
        eventTime: new Date('2026-12-03T17:42:05-03:00'),
        eventType: 'PAM_SESSION',
        identityLabel: 'Lucas Ferreira',
        actorLabel: 'BeyondTrust PAM',
        action: 'Sessão PAM Gravada',
        justification: 'Manutenção programada em Banco PRD (janela 2h).',
        evidence: 'BT-REC-88412 / JIRA-4091',
        payload: { connector: 'beyondtrust', mode: 'dry-run', session: 'BT-REC-88412' },
      },
      {
        eventTime: new Date('2026-12-04T09:00:12-03:00'),
        eventType: 'CAMPAIGN_STARTED',
        identityLabel: 'Campanha Q4/2026',
        actorLabel: 'Agente Autônomo IAM',
        action: 'Campanha Iniciada',
        justification: 'Triagem automática de 7 identidades terceirizadas (6 humanas + 1 NHI).',
        evidence: 'JOB-REC-2026-Q4',
        payload: { campaign: 'CAMP-Q4-2026', policy: '2026.12-v1' },
      },
      {
        eventTime: new Date('2026-12-08T10:18:00-03:00'),
        eventType: 'REQUEST_APPROVED',
        identityLabel: 'Juliana Ribeiro',
        actorId: userIds.fernanda,
        actorLabel: 'Fernanda Lima (Líder de Service Desk)',
        action: 'Solicitação Aprovada',
        justification: 'Acesso N1 compatível com o contrato e com o escopo da fila.',
        evidence: 'JIRA-5118',
        payload: { requestId: 'REQ-2026-003', stage: 'OWNER' },
      },
      {
        eventTime: new Date('2026-12-08T10:20:00-03:00'),
        eventType: 'REQUEST_CREATED',
        identityLabel: 'Rafael Mendes (Consultoria Alpha)',
        actorId: userIds.sponsor,
        actorLabel: 'Clebson Johnson (Sponsor / Solicitante)',
        action: 'Solicitação Criada',
        justification: 'Reforço temporário para o go-live do ERP, com acompanhamento do Service Desk.',
        evidence: 'JIRA-5120',
        payload: { requestId: 'REQ-2026-001', privileged: false, connector: 'jira', mode: 'dry-run' },
      },
      {
        eventTime: new Date('2026-12-08T10:24:00-03:00'),
        eventType: 'REQUEST_CREATED',
        identityLabel: 'Priscila Nunes (DBA)',
        actorId: userIds.sponsor,
        actorLabel: 'Clebson Johnson (Sponsor / Solicitante)',
        action: 'Solicitação Criada',
        justification: 'Migração do banco de produção no fim de semana; sessão gravada e janela de 4h.',
        evidence: 'JIRA-5121',
        payload: { requestId: 'REQ-2026-002', privileged: true, connector: 'jira', mode: 'dry-run' },
      },
    ];

    for (const event of auditEvents) {
      await appendAudit(event, db);
    }

    await db.query(
      `INSERT INTO app_meta (key, value) VALUES
        ('seed_version', '{"version":"2026.12.3"}'::jsonb),
        ('demo_seed_at', jsonb_build_object('at', now()))
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    );
  });

  const credentials = totpAccounts.map((account) => ({
    ...account,
    password: DEMO_PASSWORD,
  }));
  const setupFile = path.join(config.root, 'demo', 'setup.json');

  if (PENDING_ENROLLMENT) {
    // Evita deixar credenciais antigas de uma seed anterior em desenvolvimento.
    await rm(setupFile, { force: true }).catch(() => {});
  } else if (config.nodeEnv !== 'production') {
    try {
      const demoDir = path.dirname(setupFile);
      await mkdir(demoDir, { recursive: true });
      await writeFile(
        setupFile,
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            accounts: credentials,
            note: 'Segredos TOTP individuais gerados pela seed de desenvolvimento. Este arquivo não deve ser versionado.',
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch (error) {
      console.warn('[seed] não foi possível gravar demo/setup.json:', error.message);
    }
  }

  console.log('[seed] concluído.');
  console.log(`[seed] ${USERS.length} usuários, ${IDENTITIES.length} identidades, ${VENDORS.length} fornecedores.`);
  if (config.nodeEnv !== 'production') {
    console.log(`[seed] senha de demonstração: ${DEMO_PASSWORD}`);
  } else {
    console.log('[seed] senha de demonstração definida por DEMO_PASSWORD (não exibida em produção).');
  }

  if (PENDING_ENROLLMENT) {
    console.log('[seed] contas criadas pendentes de primeiro-login; nenhum segredo TOTP foi gerado.');
    console.log('[seed] cada usuário configura o autenticador no primeiro acesso ou por link one-time gerado pelo ADMIN.');
  } else {
    console.log(`[seed] TOTP individual gerado para ${totpAccounts.length} usuários.`);
    console.log('[seed] Use /setup.html?token=<SETUP_TOKEN> (somente desenvolvimento) para exibir os QR codes.');
  }

  await pool.end();
}

const canSeed = await ensureCanSeed();
if (canSeed) {
  await seedDemo();
}
