import {
  budgetStatusQuerySchema,
  type CreateBudgetRequest,
  type UpdateBudgetRequest,
} from '@kavo/shared';
import type { Request, RequestHandler, Response } from 'express';

import { AppError } from '../errors.js';
import { parseQuery } from '../middleware/validate.js';
import type { BudgetService } from '../services/budgets.js';
import type { ReminderService } from '../services/reminders.js';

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

const idParam = (req: Request) => String(req.params.id ?? '');

export function createBudgetsController(budgets: BudgetService) {
  return {
    list: handle(async (req, res) => {
      res.json({ data: await budgets.list(userIdOf(req)) });
    }),
    create: handle(async (req, res) => {
      const body = req.body as CreateBudgetRequest;
      res.status(201).json({ data: await budgets.create(userIdOf(req), body) });
    }),
    update: handle(async (req, res) => {
      const body = req.body as UpdateBudgetRequest;
      res.json({ data: await budgets.update(userIdOf(req), idParam(req), body) });
    }),
    remove: handle(async (req, res) => {
      await budgets.remove(userIdOf(req), idParam(req));
      res.status(204).end();
    }),
    status: handle(async (req, res) => {
      const query = parseQuery(budgetStatusQuerySchema, req.query);
      res.json({ data: await budgets.status(userIdOf(req), query) });
    }),
  };
}

export function createRemindersController(reminders: ReminderService) {
  return {
    list: handle(async (req, res) => {
      res.json({ data: await reminders.list(userIdOf(req)) });
    }),
  };
}
