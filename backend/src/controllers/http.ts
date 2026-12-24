import type { Request, RequestHandler, Response } from 'express';

import { AppError } from '../errors.js';

/** Wraps an async handler so rejections reach the error middleware. */
export const handle =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

/** `userId` always comes from the verified JWT, never from the request (§9.2). */
export function userIdOf(req: Request): string {
  const userId = req.auth?.userId;
  if (!userId) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
  return userId;
}

/** The `:id` route parameter as a string ('' when absent). */
export const idParam = (req: Request) => String(req.params.id ?? '');
