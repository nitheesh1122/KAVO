import { Router } from 'express';

import type { DbState } from '../config/db.js';

export interface HealthProbe {
  db: () => DbState;
  jevBreaker: () => string;
}

/** `GET /healthz` → `{ ok, db, jevBreaker }`; 503 when the database is down (§10.4). */
export function healthRoutes(probe: HealthProbe): Router {
  const router = Router();
  router.get('/healthz', (_req, res) => {
    const db = probe.db();
    const ok = db === 'up';
    res.status(ok ? 200 : 503).json({ data: { ok, db, jevBreaker: probe.jevBreaker() } });
  });
  return router;
}
