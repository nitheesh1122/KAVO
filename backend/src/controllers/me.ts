import { type DeleteAccountRequest, PRIVACY_NOTICE, type UpdatePrefsRequest } from '@kavo/shared';

import type { Env } from '../config/env.js';
import { clearSessionCookies } from '../middleware/cookies.js';
import type { MeService } from '../services/me.js';
import { handle, userIdOf } from './http.js';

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

    /** `DELETE /me` (+CSRF, current password): full cascade, then the cookies are cleared. */
    deleteAccount: handle(async (req, res) => {
      const { currentPassword } = req.body as DeleteAccountRequest;
      await me.deleteAccount(userIdOf(req), currentPassword);
      clearSessionCookies(res, env);
      res.status(204).end();
    }),

    completeOnboarding: handle(async (req, res) => {
      await me.completeOnboarding(userIdOf(req));
      res.status(204).end();
    }),
  };
}
