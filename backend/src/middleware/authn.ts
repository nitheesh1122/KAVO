import type { RequestHandler } from 'express';

import { AppError } from '../errors.js';
import { verifyAccessToken } from '../services/tokens.js';

/** Requires a valid `Authorization: Bearer <access JWT>`; sets `req.auth.userId`. */
export function requireAuth(accessSecret: string): RequestHandler {
  return (req, _res, next) => {
    const header = req.get('authorization');
    const match = header ? /^Bearer ([A-Za-z0-9._-]+)$/.exec(header) : null;
    if (!match?.[1]) {
      next(new AppError('AUTH_REQUIRED', 401, 'Sign in to continue'));
      return;
    }
    verifyAccessToken(accessSecret, match[1])
      .then((userId) => {
        if (!userId) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
        req.auth = { userId };
        next();
      })
      .catch(next);
  };
}
