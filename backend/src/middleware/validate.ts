import type { RequestHandler } from 'express';
import type { z } from 'zod';

import { AppError } from '../errors.js';

/**
 * Validates `req.body` against a shared Zod schema and replaces it with the
 * parsed value (unknown keys stripped). Failures list each field's message so
 * forms can show specific inline errors.
 */
export function validateBody(schema: z.ZodType): RequestHandler {
  return (req, _res, next) => {
    const result = schema.safeParse(req.body ?? {});
    if (!result.success) {
      const fields = result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      next(new AppError('VALIDATION_FAILED', 400, 'Check the highlighted fields', { fields }));
      return;
    }
    req.body = result.data;
    next();
  };
}

/** Parses query parameters with a shared schema; failures use the same field format. */
export function parseQuery<T extends z.ZodType>(schema: T, query: unknown): z.infer<T> {
  const result = schema.safeParse(query ?? {});
  if (!result.success) {
    const fields = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new AppError('VALIDATION_FAILED', 400, 'Check the filters', { fields });
  }
  return result.data;
}
