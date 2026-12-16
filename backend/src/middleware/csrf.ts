import type { RequestHandler } from 'express';

import { AppError } from '../errors.js';
import { isValidCsrfToken, safeEqual } from '../services/tokens.js';
import { CSRF_COOKIE, CSRF_HEADER } from './cookies.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Unauthenticated entry points exempt from CSRF (§6). Paths are relative to /api/v1. */
export const CSRF_EXEMPT_PATHS = new Set([
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/refresh',
]);

/**
 * Signed double-submit check (§9.3, decision 11): every mutation outside the
 * exempt list needs `X-CSRF-Token` equal to the `kavo_csrf` cookie, and the token
 * must carry a valid server signature. Mounted on the /api/v1 router.
 */
export function requireCsrf(secret: string): RequestHandler {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method) || CSRF_EXEMPT_PATHS.has(req.path)) {
      next();
      return;
    }
    const cookies = req.cookies as Record<string, unknown> | undefined;
    const cookie = cookies?.[CSRF_COOKIE];
    const header = req.get(CSRF_HEADER);
    if (
      typeof cookie !== 'string' ||
      !header ||
      !safeEqual(cookie, header) ||
      !isValidCsrfToken(secret, header)
    ) {
      next(new AppError('CSRF_FAILED', 403, 'Security check failed — reload the page and retry'));
      return;
    }
    next();
  };
}
