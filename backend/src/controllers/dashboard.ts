import { dashboardRangeQuerySchema, insightsQuerySchema, trendQuerySchema } from '@kavo/shared';

import { parseQuery } from '../middleware/validate.js';
import type { DashboardService } from '../services/dashboard.js';
import { handle, userIdOf } from './http.js';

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
