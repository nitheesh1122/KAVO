import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

import { errors as joseErrors, jwtVerify, SignJWT } from 'jose';

const ISSUER = 'kavo';
const AUDIENCE = 'kavo-api';

/** 256-bit URL-safe random token (refresh, reset, CSRF nonce). */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function newFamilyId(): string {
  return randomUUID();
}

/** Keyed hash for tokens stored at rest; a database leak alone cannot forge a session. */
export function hmacToken(secret: string, token: string): string {
  return createHmac('sha256', secret).update(token).digest('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export async function signAccessToken(
  secret: string,
  userId: string,
  ttlMs: number,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + Math.floor(ttlMs / 1000))
    .sign(new TextEncoder().encode(secret));
}

/** Returns the user id, or `null` for any invalid, expired or tampered token. */
export async function verifyAccessToken(secret: string, token: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch (err) {
    if (err instanceof joseErrors.JOSEError) return null;
    throw err;
  }
}

/** Signed double-submit CSRF token: `nonce.hmac(nonce)` (§9.3, decision 11). */
export function issueCsrfToken(secret: string): string {
  const nonce = randomToken();
  return `${nonce}.${hmacToken(secret, nonce)}`;
}

export function isValidCsrfToken(secret: string, token: string): boolean {
  const [nonce, signature, extra] = token.split('.');
  if (!nonce || !signature || extra !== undefined) return false;
  return safeEqual(signature, hmacToken(secret, nonce));
}
