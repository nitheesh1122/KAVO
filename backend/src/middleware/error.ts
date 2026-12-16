import type { ErrorEnvelope } from '@kavo/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';

import type { Logger } from '../config/logger.js';
import { AppError } from '../errors.js';

export { AppError };

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 404, 'Resource not found'));
};

/** Body-parser failures (malformed JSON, oversize body) carry a 4xx `status`. */
function isClientBodyError(err: unknown): err is { status: number; type: string } {
  return (
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    'status' in err &&
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500
  );
}

export function createErrorHandler(logger?: Logger): ErrorRequestHandler {
  return (err: unknown, req, res, _next) => {
    if (err instanceof AppError) {
      const body: ErrorEnvelope = {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      };
      res.status(err.httpStatus).json(body);
      return;
    }

    if (isClientBodyError(err)) {
      const body: ErrorEnvelope = {
        error: { code: 'VALIDATION_FAILED', message: 'Request body could not be read' },
      };
      res.status(err.status === 413 ? 413 : 400).json(body);
      return;
    }

    // Only the error's type and message are logged — never the request body.
    logger?.error(
      {
        requestId: req.requestId,
        route: req.originalUrl.split('?')[0],
        err: err instanceof Error ? { name: err.name, message: err.message } : 'non-error thrown',
      },
      'unhandled error',
    );
    // Unknown errors never leak internals to the client.
    const body: ErrorEnvelope = { error: { code: 'INTERNAL', message: 'Internal server error' } };
    res.status(500).json(body);
  };
}

export const errorHandler: ErrorRequestHandler = createErrorHandler();
