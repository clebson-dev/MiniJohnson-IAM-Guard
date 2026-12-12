import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function encryptionKey() {
  const raw = process.env.TOTP_ENCRYPTION_KEY;
  if (raw) {
    const key = Buffer.from(raw, 'base64');
    if (key.length !== 32) {
      throw new Error('TOTP_ENCRYPTION_KEY deve ter 32 bytes em base64.');
    }
    return key;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('TOTP_ENCRYPTION_KEY é obrigatório em produção.');
  }

  return crypto.createHash('sha256').update('minijohnson-dev-only').digest();
}

export const config = {
  root,
  port: Number(process.env.PORT || 3000),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  appMode: process.env.APP_MODE || 'production',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://minijohnson:minijohnson@localhost:5432/minijohnson',
  cookieSecure: process.env.COOKIE_SECURE !== 'false',
  trustProxy: process.env.TRUST_PROXY !== 'false',
  sessionHours: Number(process.env.SESSION_HOURS || 8),
  mfaChallengeMinutes: Number(process.env.MFA_CHALLENGE_MINUTES || 5),
  totpIssuer: process.env.TOTP_ISSUER || 'MiniJohnson IAM Guard',
  totpEncryptionKey: encryptionKey(),
  demoPassword: process.env.DEMO_PASSWORD || 'MiniJohnson#2026',
  demoHints: process.env.DEMO_HINTS === 'true',
  setupToken: process.env.SETUP_TOKEN || '',
  setupEnabled:
    process.env.SETUP_ENABLED === 'true' ||
    (process.env.SETUP_ENABLED !== 'false' && (process.env.NODE_ENV || 'development') !== 'production'),
  enrollmentLinkMinutes: Number(process.env.ENROLLMENT_LINK_MINUTES || 15),
  appOrigin: process.env.APP_ORIGIN || '',
  logLevel: process.env.LOG_LEVEL || 'info',
  jobsEnabled: process.env.JOBS_ENABLED !== 'false',
  autoMigrate: process.env.AUTO_MIGRATE !== 'false',
};
