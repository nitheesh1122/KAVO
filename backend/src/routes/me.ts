import { deleteAccountRequestSchema, updatePrefsRequestSchema } from '@kavo/shared';
import { Router, type RequestHandler } from 'express';

import type { createMeController } from '../controllers/me.js';
import { validateBody } from '../middleware/validate.js';

/** `/me` routes: privacy text, preferences, onboarding and account deletion. */
export function meRoutes(
  controller: ReturnType<typeof createMeController>,
  requireAuth: RequestHandler,
  credentialLimiter: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/privacy', controller.privacy);
  router.delete(
    '/',
    credentialLimiter,
    validateBody(deleteAccountRequestSchema),
    controller.deleteAccount,
  );
  router.patch('/prefs', validateBody(updatePrefsRequestSchema), controller.updatePrefs);
  router.post('/onboarding/complete', controller.completeOnboarding);
  return router;
}
