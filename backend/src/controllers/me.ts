import { PRIVACY_NOTICE, type UpdatePrefsRequest } from '@kavo/shared';
import type { Request, RequestHandler, Response } from 'express';

import type { Env } from '../config/env.js';
import { AppError } from '../errors.js';
import { clearSessionCookies } from '../middleware/cookies.js';
import type { MeService } from '../services/me.js';

const handle =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

/** `userId` always comes from the verified JWT, never from the request (§9.2). */
function userIdOf(req: Request): string {
  const userId = req.auth?.userId;
  if (!userId) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
  return userId;
}

export function createMeController(me: MeService, env: Pick<Env, 'NODE_ENV' | 'COOKIE_DOMAIN'>) {
  return {
    // Exact description of external processing — the same object the UI renders (§9.6).
    privacy: handle(async (_req, res) => {
      res.json({ data: PRIVACY_NOTICE });
    }),

    updatePrefs: handle(async (req, res) => {
      await me.updatePrefs(userIdOf(req), req.body as UpdatePrefsRequest);
      res.status(204).end();
    }),

    /** `DELETE /me` (+CSRF): full cascade, then the session cookies are cleared. */
    deleteAccount: handle(async (req, res) => {
      await me.deleteAccount(userIdOf(req));
      clearSessionCookies(res, env);
      res.status(204).end();
    }),

    completeOnboarding: handle(async (req, res) => {
      await me.completeOnboarding(userIdOf(req));
      res.status(204).end();
    }),
  };
}
