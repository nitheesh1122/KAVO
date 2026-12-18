import { type RequestHandler, Router } from 'express';

import type { createDashboardController } from '../controllers/dashboard.js';

/** `/dashboard` read model (§6). Every figure is scoped to the signed-in user. */
export function dashboardRoutes(
  controller: ReturnType<typeof createDashboardController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/bounds', controller.bounds);
  router.get('/summary', controller.summary);
  router.get('/by-category', controller.byCategory);
  router.get('/trend', controller.trend);
  router.get('/insights', controller.insights);
  return router;
}
