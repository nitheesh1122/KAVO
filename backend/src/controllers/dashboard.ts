import { dashboardRangeQuerySchema, insightsQuerySchema, trendQuerySchema } from '@kavo/shared';
import type { Request, RequestHandler, Response } from 'express';

import { AppError } from '../errors.js';
import { parseQuery } from '../middleware/validate.js';
import type { DashboardService } from '../services/dashboard.js';

const handle =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

/** `userId` always comes from the verified JWT, never from the request (§9.2). */
function userIdOf(req: Request): string {
  const userId = req.auth?.userId;
  if (!userId) throw new AppError('AUTH_REQUIRED', 401, 'Sign in to continue');
  return userId;
}

export function createDashboardController(dashboard: DashboardService) {
  return {
    bounds: handle(async (req, res) => {
      res.json({ data: await dashboard.bounds(userIdOf(req)) });
    }),
    summary: handle(async (req, res) => {
      const range = parseQuery(dashboardRangeQuerySchema, req.query);
      res.json({ data: await dashboard.summary(userIdOf(req), range) });
    }),
    byCategory: handle(async (req, res) => {
      const range = parseQuery(dashboardRangeQuerySchema, req.query);
      res.json({ data: await dashboard.byCategory(userIdOf(req), range) });
    }),
    trend: handle(async (req, res) => {
      const { months, to } = parseQuery(trendQuerySchema, req.query);
      res.json({ data: await dashboard.trend(userIdOf(req), months, to) });
    }),
    insights: handle(async (req, res) => {
      const { month } = parseQuery(insightsQuerySchema, req.query);
      res.json({ data: await dashboard.insights(userIdOf(req), month) });
    }),
  };
}
