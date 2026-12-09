import pg from 'pg';
import { config } from './config.js';

const { Pool, types } = pg;

// DATE must stay as YYYY-MM-DD; using a JS Date here causes timezone drift.
types.setTypeParser(1082, (value) => value);

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on('error', (error) => {
  console.error('[db] erro inesperado no pool:', error.message);
});

export function query(text, params) {
  return pool.query(text, params);
}

export async function one(text, params) {
  const result = await pool.query(text, params);
  return result.rows[0] ?? null;
}

export async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
