import { updatePrefsRequestSchema } from '@kavo/shared';
import { Router, type RequestHandler } from 'express';

import type { createMeController } from '../controllers/me.js';
import { validateBody } from '../middleware/validate.js';

/** `/me` routes. Account deletion (`DELETE /me`) lands with the Phase E cascade. */
export function meRoutes(
  controller: ReturnType<typeof createMeController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/privacy', controller.privacy);
  router.patch('/prefs', validateBody(updatePrefsRequestSchema), controller.updatePrefs);
  router.post('/onboarding/complete', controller.completeOnboarding);
  return router;
}
