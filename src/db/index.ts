import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';
import { SUPABASE_DATABASE_URL } from '../supabaseConfig.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function sanitizePostgresUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  // Clean accidental square brackets like postgres:[password]@host -> postgres:password@host
  let cleaned = url.replace(/:(?:\[([^\]]+)\])(@)/, ':$1$2');
  // Automatically upgrade IPv6-only direct host db.nynaetekcxplzfuworal.supabase.co to IPv4 Supavisor pooler
  if (cleaned.includes('db.nynaetekcxplzfuworal.supabase.co')) {
    cleaned = cleaned
      .replace('://postgres:', '://postgres.nynaetekcxplzfuworal:')
      .replace('@db.nynaetekcxplzfuworal.supabase.co', '@aws-1-eu-west-1.pooler.supabase.com');
  }
  // Automatically upgrade Supabase Session Mode (:5432) on Supavisor to Transaction Mode (:6543)
  if (cleaned.includes('pooler.supabase.com:5432')) {
    cleaned = cleaned.replace('pooler.supabase.com:5432', 'pooler.supabase.com:6543');
  }
  // Strip ?sslmode=... so pg v8 uses the explicit ssl: { rejectUnauthorized: false } option cleanly
  if (cleaned.includes('sslmode=')) {
    cleaned = cleaned
      .replace(/([?&])sslmode=[^&]*&?/i, '$1')
      .replace(/[?&]$/, '');
  }
  return cleaned;
}

function isTransientConnectionError(err: any): boolean {
  const code = String(err?.code || err?.cause?.code || '').toUpperCase();
  const msg = String(err?.message || err?.cause?.message || '').toLowerCase();
  return (
    code === 'ECONNRESET' ||
    code === 'ETIMEDOUT' ||
    code === 'EPIPE' ||
    code === 'ENOTFOUND' ||
    code === '57P01' ||
    code === '57P02' ||
    code === '57P03' ||
    code === '08001' ||
    code === '08003' ||
    code === '08006' ||
    code === '08P01' ||
    msg.includes('connection terminated') ||
    msg.includes('connection ended') ||
    msg.includes('client has encountered a connection error') ||
    msg.includes('timeout exceeded when trying to connect') ||
    msg.includes('maxclientsinsessionmode') ||
    msg.includes('econnreset')
  );
}

function attachPoolResilience(targetPool: Pool): Pool {
  if ((targetPool as any)._resilienceAttached) return targetPool;
  (targetPool as any)._resilienceAttached = true;

  targetPool.on('error', (err) => {
    console.error('Unexpected error on idle SQL pool client (discarded cleanly):', err?.message || err);
  });

  const origQuery = targetPool.query.bind(targetPool);
  (targetPool as any).query = function retryableQuery(...args: any[]) {
    if (typeof args[args.length - 1] === 'function') {
      return (origQuery as any)(...args);
    }
    return (async () => {
      let lastErr: any;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          return await (origQuery as any)(...args);
        } catch (err: any) {
          lastErr = err;
          if (!isTransientConnectionError(err) || attempt === 3) {
            throw err;
          }
          await new Promise((r) => setTimeout(r, 50 * (attempt + 1)));
        }
      }
      throw lastErr;
    })();
  };

  return targetPool;
}

const POOL_MAX = process.env.VERCEL ? 4 : 8;
const IDLE_TIMEOUT_MS = process.env.VERCEL ? 1500 : 10000;

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const rawConnectionString =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.SUPABASE_DB_URL ||
      (SUPABASE_DATABASE_URL && SUPABASE_DATABASE_URL.startsWith('postgres') ? SUPABASE_DATABASE_URL : undefined);

    const connectionString = sanitizePostgresUrl(rawConnectionString) || sanitizePostgresUrl(SUPABASE_DATABASE_URL);

    // Note: Do NOT pass `statement_timeout` inside Pool constructor config because Supavisor
    // Transaction Mode (:6543) drops startup options (`-c statement_timeout=...`).
    if (connectionString) {
      global._postgresPool = new Pool({
        connectionString,
        ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
        max: POOL_MAX,
        idleTimeoutMillis: IDLE_TIMEOUT_MS,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 10000,
        query_timeout: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 5000,
      });
    } else if (process.env.SQL_HOST) {
      global._postgresPool = new Pool({
        host: process.env.SQL_HOST,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
        ssl: false,
        max: POOL_MAX,
        idleTimeoutMillis: IDLE_TIMEOUT_MS,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 10000,
        query_timeout: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 5000,
      });
    } else {
      global._postgresPool = new Pool({
        connectionString: sanitizePostgresUrl(SUPABASE_DATABASE_URL),
        ssl: { rejectUnauthorized: false },
        max: POOL_MAX,
        idleTimeoutMillis: IDLE_TIMEOUT_MS,
        allowExitOnIdle: true,
        connectionTimeoutMillis: 10000,
        query_timeout: 15000,
        keepAlive: true,
        keepAliveInitialDelayMillis: 5000,
      });
    }

    attachPoolResilience(global._postgresPool);
  }
  return global._postgresPool!;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
