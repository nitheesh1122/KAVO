import {
  forgotPasswordRequestSchema,
  loginRequestSchema,
  registerRequestSchema,
  resetPasswordRequestSchema,
} from '@kavo/shared';
import { Router, type RequestHandler } from 'express';

import type { createAuthController } from '../controllers/auth.js';
import { validateBody } from '../middleware/validate.js';

export function authRoutes(
  controller: ReturnType<typeof createAuthController>,
  requireAuth: RequestHandler,
  loginLimiter: RequestHandler,
): Router {
  const router = Router();
  router.post('/register', validateBody(registerRequestSchema), controller.register);
  router.post('/login', loginLimiter, validateBody(loginRequestSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post(
    '/forgot-password',
    validateBody(forgotPasswordRequestSchema),
    controller.forgotPassword,
  );
  router.post(
    '/reset-password',
    validateBody(resetPasswordRequestSchema),
    controller.resetPassword,
  );
  router.get('/me', requireAuth, controller.me);
  return router;
}
