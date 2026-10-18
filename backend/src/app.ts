import express, { type Express } from 'express';

import { errorHandler, notFoundHandler } from './middleware/error.js';

/**
 * Builds the Express app without binding a port, so tests can drive it with
 * supertest. The full middleware chain (§2.2) and the /api/v1 routes are added
 * in their phases; until then every request resolves to the NOT_FOUND envelope.
 */
export function createApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
