import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const host = (process.env.SQL_HOST || '').trim();
    const isLocalHost =
      !host || host === '127.0.0.1' || host === 'localhost' || host === '::1';
    const shouldUseSsl =
      process.env.SQL_SSL === 'true' ||
      (!isLocalHost && process.env.SQL_SSL !== 'false');

    global._postgresPool = new Pool({
      host,
      port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      ...(shouldUseSsl ? { ssl: { rejectUnauthorized: false } } : {}),
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const TRANSIENT_DB_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EPIPE',
  'ENETUNREACH',
  'EAI_AGAIN',
  '57P01',
  '57P02',
  '57P03',
  '08000',
  '08001',
  '08003',
  '08004',
  '08006',
  '53300',
]);

export function isTransientDbError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as { code?: unknown; cause?: unknown; message?: unknown };
  const code = typeof record.code === 'string' ? record.code : '';
  if (TRANSIENT_DB_CODES.has(code)) return true;

  const causeCode =
    record.cause && typeof record.cause === 'object' && 'code' in record.cause
      ? String((record.cause as { code?: unknown }).code || '')
      : '';
  if (TRANSIENT_DB_CODES.has(causeCode)) return true;

  const message = typeof record.message === 'string' ? record.message.toLowerCase() : '';
  return (
    message.includes('connection terminated') ||
    message.includes('connection timeout') ||
    message.includes('socket hang up') ||
    message.includes('server closed the connection') ||
    message.includes('client has encountered a connection error') ||
    message.includes('econnreset')
  );
}

const pool = createPool();
export const db = drizzle(pool, { schema });
