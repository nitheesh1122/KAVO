import { PRIVACY_NOTICE, type UpdatePrefsRequest } from '@kavo/shared';
import type { Request, RequestHandler, Response } from 'express';

import { AppError } from '../errors.js';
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

export function createMeController(me: MeService) {
  return {
    // Exact description of external processing — the same object the UI renders (§9.6).
    privacy: handle(async (_req, res) => {
      res.json({ data: PRIVACY_NOTICE });
    }),

    updatePrefs: handle(async (req, res) => {
      await me.updatePrefs(userIdOf(req), req.body as UpdatePrefsRequest);
      res.status(204).end();
    }),

    completeOnboarding: handle(async (req, res) => {
      await me.completeOnboarding(userIdOf(req));
      res.status(204).end();
    }),
  };
}
