import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, Router } from 'express';
import helmet from 'helmet';

import { dbState } from './config/db.js';
import type { Env } from './config/env.js';
import type { Logger } from './config/logger.js';
import { createAuthController } from './controllers/auth.js';
import { createBudgetsController, createRemindersController } from './controllers/budgets.js';
import { createDashboardController } from './controllers/dashboard.js';
import { createMeController } from './controllers/me.js';
import {
  createReviewController,
  createTransactionsController,
} from './controllers/transactions.js';
import { createUploadsController } from './controllers/uploads.js';
import { requireAuth } from './middleware/authn.js';
import { CSRF_HEADER } from './middleware/cookies.js';
import { requireCsrf } from './middleware/csrf.js';
import { createErrorHandler, notFoundHandler } from './middleware/error.js';
import {
  createForgotPasswordLimiter,
  createGlobalLimiter,
  createLoginLimiter,
  createUploadLimiter,
  RATE_LIMITS,
  type RateLimits,
} from './middleware/rateLimit.js';
import { requestContext } from './middleware/requestId.js';
import { authRoutes } from './routes/auth.js';
import { budgetRoutes, reminderRoutes } from './routes/budgets.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { reviewRoutes, transactionRoutes } from './routes/transactions.js';
import { uploadRoutes } from './routes/uploads.js';
import { createAuthService } from './services/auth.js';
import type { Mailer } from './services/email.js';
import { createBudgetService } from './services/budgets.js';
import { createDashboardService } from './services/dashboard.js';
import { createMeService } from './services/me.js';
import { createReminderService } from './services/reminders.js';
import { createReviewService } from './services/review.js';
import { createTransactionService } from './services/transactions.js';
import type { DecisionLayer } from './services/jev/decisionLayer.js';
import type { UploadService } from './services/upload.js';

export interface AppDeps {
  env: Env;
  logger: Logger;
  mailer: Mailer;
  decisionLayer: Pick<
    DecisionLayer,
    'breakerStatus' | 'categorizeRows' | 'scoreBudgets' | 'surfaceReminders'
  >;
  /** Built by the caller with its job queue (see server.ts), so tests can drain it. */
  uploads: UploadService;
  /**
   * Test harnesses only (the E2E server signs in many times from one IP).
   * `server.ts` never passes this, so production always uses RATE_LIMITS.
   */
  rateLimits?: RateLimits;
}

/**
 * Builds the Express app without binding a port, so tests can drive it with
 * supertest. Middleware order follows §2.2:
 * requestId·pino → helmet → cors → csrf → rateLimit → authn → validate → handler → error.
 */
export function createApp(deps: AppDeps): Express {
  const { env, logger } = deps;
  const limits = deps.rateLimits ?? RATE_LIMITS;
  const app = express();

  app.disable('x-powered-by');
  // Behind Render's proxy in production: trust exactly one hop for client IPs (rate limits).
  if (env.NODE_ENV === 'production') app.set('trust proxy', 1);

  app.use(requestContext(logger));
  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['authorization', 'content-type', CSRF_HEADER],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = Router();
  api.use(requireCsrf(env.CSRF_SECRET));
  api.use(createGlobalLimiter(limits.globalPerMinute));

  const authn = requireAuth(env.JWT_ACCESS_SECRET);
  const authService = createAuthService(
    {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessTtlMs: env.ACCESS_TTL,
      refreshTtlMs: env.REFRESH_TTL,
      appUrl: env.APP_URL,
    },
    deps.mailer,
    logger,
  );

  api.use(healthRoutes({ db: dbState, jevBreaker: () => deps.decisionLayer.breakerStatus() }));
  api.use(
    '/auth',
    authRoutes(
      createAuthController(authService, env),
      authn,
      createLoginLimiter(limits.loginPerMinute),
      createForgotPasswordLimiter(limits.forgotPasswordPer15Min),
    ),
  );
  api.use('/me', meRoutes(createMeController(createMeService(), env), authn));
  api.use(
    '/uploads',
    uploadRoutes(
      createUploadsController(deps.uploads),
      authn,
      createUploadLimiter(limits.uploadsPerHour),
      env.UPLOAD_MAX_MB * 1024 * 1024,
    ),
  );

  const transactions = createTransactionService({ decisionLayer: deps.decisionLayer, logger });
  api.use('/transactions', transactionRoutes(createTransactionsController(transactions), authn));
  api.use('/review', reviewRoutes(createReviewController(createReviewService()), authn));

  api.use(
    '/dashboard',
    dashboardRoutes(createDashboardController(createDashboardService()), authn),
  );

  api.use(
    '/budgets',
    budgetRoutes(
      createBudgetsController(createBudgetService({ decisionLayer: deps.decisionLayer })),
      authn,
    ),
  );
  api.use(
    '/reminders',
    reminderRoutes(
      createRemindersController(createReminderService({ decisionLayer: deps.decisionLayer })),
      authn,
    ),
  );

  app.use('/api/v1', api);
  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
