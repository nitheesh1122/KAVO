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
  createCredentialLimiter,
  createForgotPasswordLimiter,
  createGlobalLimiter,
  createLoginLimiter,
  createRegisterLimiter,
  createUploadLimiter,
  RATE_LIMITS,
  type RateLimits,
  type StoreFactory,
} from './middleware/rateLimit.js';
import { requestContext } from './middleware/requestId.js';
import { authRoutes } from './routes/auth.js';
import { budgetRoutes, reminderRoutes } from './routes/budgets.js';
import { dashboardRoutes } from './routes/dashboard.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';
import { reviewRoutes, transactionRoutes } from './routes/transactions.js';
import { uploadRoutes } from './routes/uploads.js';
import { httpMetrics } from './middleware/httpMetrics.js';
import { metricsRoutes } from './routes/metrics.js';
import { createAuthService } from './services/auth.js';
import { createMetricsRegistry, type MetricsRegistry } from './services/observability/registry.js';
import { createMongoLoginBackoff } from './services/loginBackoff.js';
import { MongoRateLimitStore } from './services/sharedState/rateLimitStore.js';
import type { BackgroundTasks } from './services/background.js';
import { type Mailer, withRetries } from './services/email.js';
import { createBudgetService } from './services/budgets.js';
import { createDashboardService } from './services/dashboard.js';
import { createMeService } from './services/me.js';
import { createReminderService } from './services/reminders.js';
import { createReviewService } from './services/review.js';
import { createSessionValidator } from './services/sessions.js';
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
  /** Background work such as reset emails; tests pass theirs so they can wait for it. */
  background?: BackgroundTasks;
  /** OBS-1: shared with server.ts so jobs can add gauges; created here when omitted. */
  metrics?: MetricsRegistry;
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
  const metrics = deps.metrics ?? createMetricsRegistry();
  app.use(httpMetrics(metrics));
  metrics.gauge('kavo_jev_breaker_open', 'Jev circuit breaker open (1) or not (0)', () =>
    deps.decisionLayer.breakerStatus() === 'open' ? 1 : 0,
  );
  // OBS-1: off unless METRICS_TOKEN is set; then a bearer token is required.
  if (env.METRICS_TOKEN) app.use(metricsRoutes(metrics, env.METRICS_TOKEN));
  // CRIT-1 groundwork: retries with backoff around whichever transport is configured.
  const emailRetries = metrics.counter('kavo_email_retries_total', 'Email sends retried');
  const emailFailures = metrics.counter(
    'kavo_email_failures_total',
    'Email sends that failed after every retry',
  );
  const mailer = withRetries(deps.mailer, {
    logger,
    onRetry: () => emailRetries.inc(),
    onFailure: () => emailFailures.inc(),
  });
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
  // SEC-3: with SHARED_STATE=mongo every instance shares rate-limit and backoff counters.
  const shared = env.SHARED_STATE === 'mongo';
  const storeFor: StoreFactory | undefined = shared
    ? (prefix) => new MongoRateLimitStore(prefix)
    : undefined;
  api.use(createGlobalLimiter(limits.globalPerMinute, storeFor));

  const sessions = createSessionValidator();
  const authn = requireAuth(env.JWT_ACCESS_SECRET, sessions);
  // One shared per-IP budget for every bcrypt-backed credential check (SEC-2).
  const credentialLimiter = createCredentialLimiter(
    limits.credentialPerMinute ?? RATE_LIMITS.credentialPerMinute,
    storeFor,
  );
  const authService = createAuthService(
    {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessTtlMs: env.ACCESS_TTL,
      refreshTtlMs: env.REFRESH_TTL,
      appUrl: env.APP_URL,
    },
    mailer,
    logger,
    {
      sessions,
      ...(shared ? { backoff: createMongoLoginBackoff() } : {}),
      ...(deps.background ? { background: deps.background } : {}),
    },
  );

  api.use(healthRoutes({ db: dbState, jevBreaker: () => deps.decisionLayer.breakerStatus() }));
  api.use(
    '/auth',
    authRoutes(
      createAuthController(authService, env),
      authn,
      createLoginLimiter(limits.loginPerMinute, storeFor),
      createForgotPasswordLimiter(limits.forgotPasswordPer15Min, storeFor),
      createRegisterLimiter(limits.registerPerMinute ?? RATE_LIMITS.registerPerMinute, storeFor),
      credentialLimiter,
    ),
  );
  api.use(
    '/me',
    meRoutes(createMeController(createMeService({ sessions }), env), authn, credentialLimiter),
  );
  api.use(
    '/uploads',
    uploadRoutes(
      createUploadsController(deps.uploads),
      authn,
      createUploadLimiter(limits.uploadsPerHour, storeFor),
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
