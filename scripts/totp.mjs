import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { authenticator } from 'otplib';

const email = process.argv[2];
const setupFile = path.resolve(process.cwd(), 'demo', 'setup.json');

let accounts;
try {
  const data = JSON.parse(await readFile(setupFile, 'utf8'));
  accounts = Array.isArray(data.accounts) ? data.accounts : [];
} catch {
  console.error('demo/setup.json não encontrado. Rode a seed em desenvolvimento (npm run db:seed).');
  process.exit(1);
}

const selected = email
  ? accounts.filter((account) => account.email.toLowerCase() === email.toLowerCase())
  : accounts;

if (!selected.length) {
  console.error(email ? `Conta não encontrada em demo/setup.json: ${email}` : 'Nenhuma conta na seed.');
  process.exit(1);
}

const seconds = 30 - (Math.floor(Date.now() / 1000) % 30);
for (const account of selected) {
  const token = authenticator.generate(account.totpSecret);
  console.log(
    `${account.email.padEnd(38)} ${account.role.padEnd(12)} ${token}  (válido por ~${seconds}s)`,
  );
}

console.log('\nCada conta tem um segredo TOTP individual. Senha: DEMO_PASSWORD (.env).');
