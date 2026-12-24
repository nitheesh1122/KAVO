import type { RequestHandler } from 'express';

import { AppError } from '../errors.js';
import type { SessionValidator } from '../services/sessions.js';
import { verifyAccessClaims } from '../services/tokens.js';

/**
 * Requires a valid `Authorization: Bearer <access JWT>`; sets `req.auth.userId`.
 * With a session validator (ACC-1) the token must also belong to a user that
 * still exists, at the session generation it was issued for.
 */
export function requireAuth(accessSecret: string, sessions?: SessionValidator): RequestHandler {
  return (req, _res, next) => {
    const header = req.get('authorization');
    const match = header ? /^Bearer ([A-Za-z0-9._-]+)$/.exec(header) : null;
    if (!match?.[1]) {
      next(new AppError('AUTH_REQUIRED', 401, 'Sign in to continue'));
      return;
    }
    verifyAccessClaims(accessSecret, match[1])
      .then(async (claims) => {
        if (!claims) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
        if (sessions && !(await sessions.isCurrent(claims.userId, claims.authVersion))) {
          throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
        }
        req.auth = { userId: claims.userId };
        next();
      })
      .catch(next);
  };
}
