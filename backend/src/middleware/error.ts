import type { ErrorCode, ErrorEnvelope } from '@kavo/shared';
import type { ErrorRequestHandler, RequestHandler } from 'express';

/** The only error type handlers should throw (§4 error taxonomy). */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly httpStatus: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError('NOT_FOUND', 404, 'Resource not found'));
};

export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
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

  // Unknown errors never leak internals to the client.
  const body: ErrorEnvelope = { error: { code: 'INTERNAL', message: 'Internal server error' } };
  res.status(500).json(body);
};
