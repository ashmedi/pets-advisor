/** Shared-password gate. Uses Web Crypto only. */
export const AUTH_COOKIE = 'site_auth';
export const AUTH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export type AuthEnv = Record<string, string | undefined>;

export type Gate = 'open' | 'password' | 'misconfigured';

/**
 * 'open' only when no password is set and the app is not on Vercel. It is never publicly open
 * by accident.
 */
export function gateFor({ SITE_PASSWORD, SITE_COOKIE_SECRET, VERCEL }: AuthEnv): Gate {
  if (VERCEL && (!SITE_PASSWORD || !SITE_COOKIE_SECRET)) return 'misconfigured';
  if (!SITE_PASSWORD) return 'open';
  return SITE_COOKIE_SECRET ? 'password' : 'misconfigured';
}

const encoder = new TextEncoder();

async function hmac(text: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ]);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(text));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time for equal lengths; both arguments are HMAC digests here. */
function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export async function isCorrectPassword(given: string, password: string, secret: string): Promise<boolean> {
  return sameText(await hmac(given, secret), await hmac(password, secret));
}

/** The password is part of the signed text, so changing it signs everyone out. */
export async function createToken(password: string, secret: string, now = Date.now()): Promise<string> {
  const expires = now + AUTH_MAX_AGE_SECONDS * 1000;
  return `${expires}.${await hmac(`${expires}.${password}`, secret)}`;
}

export async function verifyToken(
  token: string | undefined,
  password: string,
  secret: string,
  now = Date.now(),
): Promise<boolean> {
  const [expires, signature, ...rest] = (token ?? '').split('.');
  if (!expires || !signature || rest.length > 0 || !/^\d+$/.test(expires) || Number(expires) <= now) return false;
  return sameText(signature, await hmac(`${expires}.${password}`, secret));
}
