import type { RequestHandler } from 'express';

import type { MetricsRegistry } from '../services/observability/registry.js';

/**
 * Counts every response and times it (OBS-1). The route label is the matched
 * pattern (`/api/v1/transactions/:id`), never the raw URL, so ids and query
 * strings can't leak into metrics or blow up their cardinality.
 */
export function httpMetrics(registry: MetricsRegistry): RequestHandler {
  const requests = registry.counter(
    'kavo_http_requests_total',
    'HTTP responses by route and status class',
  );
  const duration = registry.histogram(
    'kavo_http_request_duration_seconds',
    'HTTP response time by route',
  );
  return (req, res, next) => {
    const started = process.hrtime.bigint();
    res.on('finish', () => {
      const pattern = (req.route as { path?: unknown } | undefined)?.path;
      const route = typeof pattern === 'string' ? `${req.baseUrl}${pattern}` : 'unmatched';
      const labels = { method: req.method, route };
      requests.inc({ ...labels, status: `${Math.floor(res.statusCode / 100)}xx` });
      duration.observe(labels, Number(process.hrtime.bigint() - started) / 1e9);
    });
    next();
  };
}
