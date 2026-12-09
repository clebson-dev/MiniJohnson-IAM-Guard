import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isPrivilegedPermission,
  reducedPermission,
  sha256,
  stableStringify,
} from '../server/utils.js';

test('isPrivilegedPermission reconhece permissões administrativas', () => {
  assert.equal(isPrivilegedPermission('Admin Temporário DB (JIT)'), true);
  assert.equal(isPrivilegedPermission('root access'), true);
  assert.equal(isPrivilegedPermission('Global Reader'), true);
  assert.equal(isPrivilegedPermission('Acesso privilegiado'), true);
  assert.equal(isPrivilegedPermission('superuser'), true);
  assert.equal(isPrivilegedPermission('Agente N1 Atendimento'), false);
  assert.equal(isPrivilegedPermission('Leitor de Logs (Auditoria)'), false);
});

test('reducedPermission aplica menor privilégio por tipo de permissão', () => {
  assert.equal(
    reducedPermission('Admin Financeiro + QA'),
    'Operador Financeiro (somente leitura)',
  );
  assert.equal(
    reducedPermission('Admin Temporário DB (JIT)'),
    'Operador (sem privilégios administrativos)',
  );
  assert.equal(reducedPermission('API Key Leitura/Escrita'), 'Leitura restrita');
  assert.equal(
    reducedPermission('Agente N1 Atendimento'),
    'Agente N1 Atendimento (escopo reduzido)',
  );
});

test('stableStringify ordena chaves e é determinístico', () => {
  const left = { b: 2, a: 1, nested: { z: true, c: null } };
  const right = { nested: { c: null, z: true }, a: 1, b: 2 };
  assert.equal(stableStringify(left), stableStringify(right));
  assert.equal(
    stableStringify(left),
    '{"a":1,"b":2,"nested":{"c":null,"z":true}}',
  );
});

test('sha256 produz o vetor conhecido de "abc"', () => {
  assert.equal(
    sha256('abc'),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});
