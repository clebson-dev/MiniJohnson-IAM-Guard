import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  normalizeRecoveryCode,
  verifyTotp,
} from '../server/auth.js';
import { maskEmail } from '../server/utils.js';

test('generateTotpSecret gera segredo base32 utilizável', () => {
  const secret = generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{16,64}$/);
  assert.notEqual(secret, generateTotpSecret());
});

test('cada usuário recebe um segredo TOTP distinto', () => {
  const secrets = new Set(Array.from({ length: 20 }, () => generateTotpSecret()));
  assert.equal(secrets.size, 20);
});

test('generateRecoveryCodes gera códigos únicos no formato XXXX-XXXX', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const code of codes) assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
});

test('normalizeRecoveryCode ignora caixa, espaços e separadores', () => {
  assert.equal(normalizeRecoveryCode(' abcd-efgh '), 'ABCDEFGH');
  assert.equal(normalizeRecoveryCode('ABCD EFGH'), 'ABCDEFGH');
});

test('hashRecoveryCode é determinístico e normaliza a entrada', () => {
  assert.equal(hashRecoveryCode('abcd-efgh'), hashRecoveryCode('ABCD EFGH'));
  assert.notEqual(hashRecoveryCode('abcd-efgh'), hashRecoveryCode('abcd-efgi'));
});

test('verifyTotp aceita código gerado para o segredo individual', async () => {
  const { authenticator } = await import('otplib');
  const secret = generateTotpSecret();
  const token = authenticator.generate(secret);
  assert.equal(verifyTotp(token, secret), true);
  assert.equal(verifyTotp(token, generateTotpSecret()), false);
  assert.equal(verifyTotp('12345', secret), false);
});

test('maskEmail não revela o endereço completo da conta', () => {
  assert.equal(maskEmail('admin@minijohnson.local'), 'ad***@minijohnson.local');
  assert.equal(maskEmail('a@b.com'), 'a***@b.com');
  assert.equal(maskEmail('sem-arroba'), 'conta protegida');
  assert.equal(maskEmail(''), 'conta protegida');
  assert.ok(!maskEmail('carlos.silva@minijohnson.local').includes('carlos'));
});
