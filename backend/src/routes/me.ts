import { PRIVACY_NOTICE } from '@kavo/shared';
import { Router, type RequestHandler } from 'express';

/** `/me` routes. Account deletion (`DELETE /me`) lands with the Phase E cascade. */
export function meRoutes(requireAuth: RequestHandler): Router {
  const router = Router();
  // Exact description of external processing — the same object the UI renders (§9.6).
  router.get('/privacy', requireAuth, (_req, res) => {
    res.json({ data: PRIVACY_NOTICE });
  });
  return router;
}
