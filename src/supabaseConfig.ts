/**
 * ============================================================================
 * SUPABASE CONFIGURATION FILE
 * ============================================================================
 * You can paste your Supabase Project credentials directly in this file
 * OR define them in your environment variables (.env / Vercel / hosting provider).
 * ============================================================================
 */
import { createClient } from '@supabase/supabase-js';

// 1. SUPABASE PROJECT URL
// Cleaned base URL for Supabase JS client and REST calls
const envObj: Record<string, string | undefined> =
  typeof process !== 'undefined' && process.env ? process.env : {};

const rawUrl =
  envObj.SUPABASE_URL ||
  envObj.VITE_SUPABASE_URL ||
  'https://nynaetekcxplzfuworal.supabase.co';

export const SUPABASE_URL = rawUrl.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');

// 2. SUPABASE ANON / PUBLIC KEY
export const SUPABASE_ANON_KEY =
  envObj.SUPABASE_ANON_KEY ||
  envObj.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im55bmFldGVrY3hwbHpmdXdvcmFsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA2NDE5NTEsImV4cCI6MjEwNjIxNzk1MX0.gTRbT7Ru-ZBE5aQAwhOPcIkAvtu5R9Id0TbAg96AMhg';

// 3. POSTGRES DATABASE URL (IPV4-COMPATIBLE SUPAVISOR TRANSACTION POOLER - PORT 6543)
export const SUPABASE_DATABASE_URL =
  envObj.DATABASE_URL ||
  envObj.POSTGRES_URL ||
  envObj.SUPABASE_DB_URL ||
  'postgresql://postgres.nynaetekcxplzfuworal:ALO.13071996.2026@aws-1-eu-west-1.pooler.supabase.com:6543/postgres';

/**
 * Initialized Supabase Client for frontend / backend API calls
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});
