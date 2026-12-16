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
  // to prevent MaxClientsInSessionMode exhaustion across Vercel serverless lambdas
  if (cleaned.includes('pooler.supabase.com:5432')) {
    cleaned = cleaned.replace('pooler.supabase.com:5432', 'pooler.supabase.com:6543');
  }
  return cleaned;
}

const POOL_MAX = process.env.VERCEL ? 4 : 8;

export const createPool = (): Pool => {
  if (!global._postgresPool) {
    const rawConnectionString =
      process.env.DATABASE_URL ||
      process.env.POSTGRES_URL ||
      process.env.SUPABASE_DB_URL ||
      (SUPABASE_DATABASE_URL && SUPABASE_DATABASE_URL.startsWith('postgres') ? SUPABASE_DATABASE_URL : undefined);

    const connectionString = sanitizePostgresUrl(rawConnectionString) || sanitizePostgresUrl(SUPABASE_DATABASE_URL);

    if (connectionString) {
      global._postgresPool = new Pool({
        connectionString,
        ssl: connectionString.includes('localhost') ? false : { rejectUnauthorized: false },
        max: POOL_MAX,
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 8000,
        query_timeout: 12000,
        statement_timeout: 12000,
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
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 8000,
        query_timeout: 12000,
        statement_timeout: 12000,
      });
    } else {
      global._postgresPool = new Pool({
        connectionString: sanitizePostgresUrl(SUPABASE_DATABASE_URL),
        ssl: { rejectUnauthorized: false },
        max: POOL_MAX,
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 8000,
        query_timeout: 12000,
        statement_timeout: 12000,
      });
    }

    if (global._postgresPool) {
      global._postgresPool.on('error', (err) => {
        console.error('Unexpected error on idle SQL pool client:', err);
      });
    }
  }
  return global._postgresPool!;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });
