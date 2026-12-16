import type { CookieOptions, Response } from 'express';

import type { Env } from '../config/env.js';

export const REFRESH_COOKIE = 'kavo_rt';
export const CSRF_COOKIE = 'kavo_csrf';
export const CSRF_HEADER = 'x-csrf-token';
/** The refresh cookie is only ever sent to the auth routes (§9.3). */
export const REFRESH_COOKIE_PATH = '/api/v1/auth';

type CookieEnv = Pick<Env, 'NODE_ENV' | 'COOKIE_DOMAIN'>;

function baseOptions(env: CookieEnv): CookieOptions {
  const domain = env.COOKIE_DOMAIN && env.COOKIE_DOMAIN !== 'localhost' ? env.COOKIE_DOMAIN : null;
  return {
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    ...(domain ? { domain } : {}),
  };
}

/** httpOnly · Secure (production) · SameSite=Lax · path=/api/v1/auth. */
export function setRefreshCookie(res: Response, env: CookieEnv, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE, token, {
    ...baseOptions(env),
    httpOnly: true,
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

/**
 * The CSRF cookie is readable by the SPA, which echoes it in `X-CSRF-Token`
 * (double-submit). It carries no authority on its own.
 */
export function setCsrfCookie(res: Response, env: CookieEnv, token: string, expiresAt: Date) {
  res.cookie(CSRF_COOKIE, token, {
    ...baseOptions(env),
    httpOnly: false,
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookies(res: Response, env: CookieEnv) {
  res.clearCookie(REFRESH_COOKIE, {
    ...baseOptions(env),
    httpOnly: true,
    path: REFRESH_COOKIE_PATH,
  });
  res.clearCookie(CSRF_COOKIE, { ...baseOptions(env), path: '/' });
}
