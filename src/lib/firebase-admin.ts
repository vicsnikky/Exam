import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { DecodedIdToken } from 'firebase-admin/auth';

let projectId =
  process.env.FIREBASE_PROJECT_ID ||
  process.env.VITE_FIREBASE_PROJECT_ID ||
  'blissful-battery-0pthm';

try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    if (parsed?.projectId) projectId = parsed.projectId;
  }
} catch (_) {}

let cachedCerts: Record<string, string> | null = null;
let cachedCertsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error(`Failed to fetch Google public certificates (${resp.status})`);
  }
  const maxAgeMatch = (resp.headers.get('cache-control') || '').match(/max-age=(\d+)/i);
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedCerts = (await resp.json()) as Record<string, string>;
  cachedCertsExpiresAt = Date.now() + ttlMs;
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((segment.length + 3) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

async function verifyWithGoogleCerts(idToken: string): Promise<DecodedIdToken> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Invalid Firebase ID token format');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<Record<string, any>>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported Firebase token header');
  }
  const certs = await getGooglePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unknown Firebase signing key');
  }

  const sigPadded = sigB64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((sigB64.length + 3) % 4);
  const signature = Buffer.from(sigPadded, 'base64');
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid Firebase token signature');
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new Error('Firebase token expired');
  }
  if (payload.aud !== projectId || payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Firebase token audience/issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Firebase token missing subject');
  }

  return {
    ...(payload as any),
    uid: payload.sub,
  } as DecodedIdToken;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<DecodedIdToken> {
  try {
    const appPkg = 'firebase-admin/app';
    const authPkg = 'firebase-admin/auth';
    const [{ initializeApp, getApps }, { getAuth }] = await Promise.all([
      import(/* @vite-ignore */ appPkg),
      import(/* @vite-ignore */ authPkg),
    ]);
    if (!getApps().length) {
      initializeApp({ projectId });
    }
    return await getAuth().verifyIdToken(idToken);
  } catch (err: any) {
    // Fallback cleanly when Node < 22 hits jwks-rsa require('jose') ERR_REQUIRE_ESM
    if (
      err?.code === 'ERR_REQUIRE_ESM' ||
      String(err?.message || '').includes('ERR_REQUIRE_ESM') ||
      String(err?.message || '').includes('require() of ES Module')
    ) {
      return await verifyWithGoogleCerts(idToken);
    }
    throw err;
  }
}
