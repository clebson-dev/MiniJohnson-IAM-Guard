import assert from 'node:assert/strict';
import test from 'node:test';
import { assessIdentity, XAI_POLICY_VERSION } from '../server/xai.js';

function daysAgo(days) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

function identity(overrides = {}) {
  return {
    last_login_at: daysAgo(1),
    contract_status: 'Ativo',
    contract_ends_on: '2027-12-31',
    permission: 'Agente N1 Atendimento',
    mfa: true,
    is_nhi: false,
    ...overrides,
  };
}

test('contrato encerrado recomenda revogação imediata', () => {
  const result = assessIdentity(identity({ contract_status: 'Encerrado' }));
  assert.equal(result.recommendation, 'Revogar');
  assert.equal(result.risk, 'Crítico');
  assert.match(result.reason, /contrato encerrado/i);
  assert.equal(result.policy, XAI_POLICY_VERSION);
});

test('contrato vencido também recomenda revogação', () => {
  const result = assessIdentity(identity({ contract_ends_on: '2020-01-01' }));
  assert.equal(result.recommendation, 'Revogar');
  assert.equal(result.risk, 'Crítico');
});

test('inatividade superior a 30 dias recomenda revogação', () => {
  const result = assessIdentity(identity({ last_login_at: daysAgo(47) }));
  assert.equal(result.recommendation, 'Revogar');
  assert.equal(result.risk, 'Alto');
  assert.match(result.reason, /47/);
});

test('NHI privilegiada recomenda redução de escopo', () => {
  const result = assessIdentity(
    identity({ is_nhi: true, permission: 'Admin API Key Leitura/Escrita' }),
  );
  assert.equal(result.recommendation, 'Reduzir');
  assert.equal(result.risk, 'Médio');
  assert.match(result.reason, /Não-Humana/i);
});

test('permissão privilegiada sem MFA recomenda redução', () => {
  const result = assessIdentity(
    identity({ permission: 'Admin Temporário DB (JIT)', mfa: false }),
  );
  assert.equal(result.recommendation, 'Reduzir');
  assert.equal(result.risk, 'Alto');
  assert.match(result.reason, /sem MFA/i);
});

test('permissão privilegiada com MFA também recomenda redução', () => {
  const result = assessIdentity(identity({ permission: 'Admin Temporário DB (JIT)' }));
  assert.equal(result.recommendation, 'Reduzir');
  assert.equal(result.risk, 'Alto');
});

test('uso recente e contrato vigente recomenda manter', () => {
  const result = assessIdentity(identity({ last_login_at: daysAgo(2) }));
  assert.equal(result.recommendation, 'Manter');
  assert.equal(result.risk, 'Baixo');
});

test('uso antigo sem inatividade excessiva recomenda manter com risco médio', () => {
  const result = assessIdentity(identity({ last_login_at: daysAgo(14) }));
  assert.equal(result.recommendation, 'Manter');
  assert.equal(result.risk, 'Médio');
});

test('identidade sem login registrado não quebra a avaliação', () => {
  const result = assessIdentity(identity({ last_login_at: null }));
  assert.equal(result.recommendation, 'Manter');
  assert.equal(result.policy, XAI_POLICY_VERSION);
});
