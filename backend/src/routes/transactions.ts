import { resolveReviewRequestSchema, updateTransactionRequestSchema } from '@kavo/shared';
import { type RequestHandler, Router } from 'express';

import type {
  createReviewController,
  createTransactionsController,
} from '../controllers/transactions.js';
import { validateBody } from '../middleware/validate.js';

/** `/transactions` (§6). Every route needs a session; ids are scoped to its user. */
export function transactionRoutes(
  controller: ReturnType<typeof createTransactionsController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', controller.list);
  router.get('/:id', controller.get);
  router.patch('/:id', validateBody(updateTransactionRequestSchema), controller.update);
  router.delete('/:id', controller.remove);
  router.post('/:id/apply-similar', controller.applySimilar);
  return router;
}

/** `/review` (§6): the review queue. */
export function reviewRoutes(
  controller: ReturnType<typeof createReviewController>,
  requireAuth: RequestHandler,
): Router {
  const router = Router();
  router.use(requireAuth);
  router.get('/', controller.list);
  router.post('/:id/resolve', validateBody(resolveReviewRequestSchema), controller.resolve);
  router.post('/:id/dismiss', controller.dismiss);
  return router;
}
