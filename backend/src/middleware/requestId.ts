import { randomUUID } from 'node:crypto';

import type { RequestHandler } from 'express';

import type { Logger } from '../config/logger.js';

const INCOMING_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Assigns a request id and logs one line per request with the §10.3 fields only:
 * requestId, userId, route, status, latencyMs. Bodies, headers and query strings
 * are never logged.
 */
export function requestContext(logger: Logger): RequestHandler {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.requestId = incoming && INCOMING_ID.test(incoming) ? incoming : randomUUID();
    res.setHeader('x-request-id', req.requestId);

    const started = process.hrtime.bigint();
    res.on('finish', () => {
      logger.info({
        requestId: req.requestId,
        userId: req.auth?.userId,
        route: `${req.method} ${req.originalUrl.split('?')[0] ?? ''}`,
        status: res.statusCode,
        latencyMs: Number((process.hrtime.bigint() - started) / 1_000_000n),
      });
    });
    next();
  };
}
