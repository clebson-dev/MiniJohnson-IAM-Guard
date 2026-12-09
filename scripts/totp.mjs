import 'dotenv/config';
import { authenticator } from 'otplib';

const secret = process.env.DEMO_TOTP_SECRET;
if (!secret) {
  console.error('DEMO_TOTP_SECRET não definido no .env');
  process.exit(1);
}

const token = authenticator.generate(secret);
const seconds = 30 - (Math.floor(Date.now() / 1000) % 30);
console.log(`TOTP atual: ${token} (válido por ~${seconds}s)`);
console.log(`Segredo demo: ${secret}`);
console.log('Contas: admin@minijohnson.local, clebson@minijohnson.local, mariana.costa@minijohnson.local,');
console.log('        carlos.silva@minijohnson.local, helena.souza@minijohnson.local, ...');
console.log('Senha: definida em DEMO_PASSWORD (.env).');
