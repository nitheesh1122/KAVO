import { Router } from 'express';

import { safeEqual } from '../services/tokens.js';
import type { MetricsRegistry } from '../services/observability/registry.js';

/**
 * `GET /metrics` in the Prometheus text format (OBS-1). Mounted only when
 * `METRICS_TOKEN` is set, and every request must carry it as a bearer token:
 * operational numbers are not public.
 */
export function metricsRoutes(registry: MetricsRegistry, token: string): Router {
  const router = Router();
  router.get('/metrics', (req, res) => {
    const header = req.get('authorization') ?? '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!given || !safeEqual(given, token)) {
      res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in to continue' } });
      return;
    }
    res.type('text/plain; version=0.0.4').send(registry.render());
  });
  return router;
}
