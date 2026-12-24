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

/**
 * Signs an access JWT. `authVersion` (ACC-1) is the user's session generation:
 * it changes on password change/reset, so tokens issued before stop working.
 */
export async function signAccessToken(
  secret: string,
  userId: string,
  ttlMs: number,
  authVersion = 0,
): Promise<string> {
  const nowSec = Math.floor(Date.now() / 1000);
  return new SignJWT({ ver: authVersion })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setJti(randomUUID())
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + Math.floor(ttlMs / 1000))
    .sign(new TextEncoder().encode(secret));
}

export interface AccessClaims {
  userId: string;
  /** Session generation the token was issued for (0 for tokens without the claim). */
  authVersion: number;
}

/** Returns the claims, or `null` for any invalid, expired or tampered token. */
export async function verifyAccessClaims(
  secret: string,
  token: string,
): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(secret), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
    });
    if (typeof payload.sub !== 'string') return null;
    const ver = payload.ver;
    return { userId: payload.sub, authVersion: Number.isSafeInteger(ver) ? Number(ver) : 0 };
  } catch (err) {
    if (err instanceof joseErrors.JOSEError) return null;
    throw err;
  }
}

/** Returns the user id, or `null` for any invalid, expired or tampered token. */
export async function verifyAccessToken(secret: string, token: string): Promise<string | null> {
  return (await verifyAccessClaims(secret, token))?.userId ?? null;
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
