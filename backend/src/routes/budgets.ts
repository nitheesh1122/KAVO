import { createBudgetRequestSchema, updateBudgetRequestSchema } from '@kavo/shared';
import { type RequestHandler, Router } from 'express';

import type { createBudgetsController, createRemindersController } from '../controllers/budgets.js';
import { validateBody } from '../middleware/validate.js';

/** `/budgets` (§6). `status` is registered before `/:id` routes. */
export function budgetRoutes(
  controller: ReturnType<typeof createBudgetsController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', controller.list);
  router.get('/status', controller.status);
  router.post('/', validateBody(createBudgetRequestSchema), controller.create);
  router.patch('/:id', validateBody(updateBudgetRequestSchema), controller.update);
  router.delete('/:id', controller.remove);
  return router;
}

/** `/reminders` (§6): `{ dueSoon, all }`. */
export function reminderRoutes(
  controller: ReturnType<typeof createRemindersController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', controller.list);
  return router;
}
