import {
  changePasswordRequestSchema,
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
  forgotLimiter: RequestHandler,
  registerLimiter: RequestHandler,
  credentialLimiter: RequestHandler,
): Router {
  const router = Router();
  router.post(
    '/register',
    registerLimiter,
    validateBody(registerRequestSchema),
    controller.register,
  );
  router.post('/login', loginLimiter, validateBody(loginRequestSchema), controller.login);
  router.post('/refresh', controller.refresh);
  router.post('/logout', controller.logout);
  router.post(
    '/forgot-password',
    forgotLimiter,
    validateBody(forgotPasswordRequestSchema),
    controller.forgotPassword,
  );
  router.post(
    '/reset-password',
    credentialLimiter,
    validateBody(resetPasswordRequestSchema),
    controller.resetPassword,
  );
  router.post(
    '/change-password',
    requireAuth,
    credentialLimiter,
    validateBody(changePasswordRequestSchema),
    controller.changePassword,
  );
  router.get('/me', requireAuth, controller.me);
  return router;
}
