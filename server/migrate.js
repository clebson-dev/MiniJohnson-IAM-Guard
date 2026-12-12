import { readFile } from 'node:fs/promises';
import { pool } from './db.js';

const schemaUrl = new URL('./schema.sql', import.meta.url);

async function waitForDatabase(attempts = 30) {
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (error) {
      if (attempt === attempts) throw error;
      console.log(`[migrate] banco indisponível (tentativa ${attempt}/${attempts}); aguardando 2s...`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
}

console.log('[migrate] aplicando schema...');
await waitForDatabase();

const sql = await readFile(schemaUrl, 'utf8');
await pool.query(sql);

const version = await pool.query(
  `INSERT INTO app_meta (key, value)
   VALUES ('schema_version', '{"version": "2026.12.2"}'::jsonb)
   ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
   RETURNING value`,
);

console.log('[migrate] schema aplicado:', version.rows[0].value);
await pool.end();
