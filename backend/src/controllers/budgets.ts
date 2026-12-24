import {
  budgetStatusQuerySchema,
  type CreateBudgetRequest,
  type UpdateBudgetRequest,
} from '@kavo/shared';

import { parseQuery } from '../middleware/validate.js';
import type { BudgetService } from '../services/budgets.js';
import type { ReminderService } from '../services/reminders.js';
import { handle, idParam, userIdOf } from './http.js';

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
