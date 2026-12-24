import {
  reviewListQuerySchema,
  transactionListQuerySchema,
  type ResolveReviewRequest,
  type UpdateTransactionRequest,
} from '@kavo/shared';

import { parseQuery } from '../middleware/validate.js';
import type { ReviewService } from '../services/review.js';
import type { TransactionService } from '../services/transactions.js';
import { handle, idParam, userIdOf } from './http.js';

export function createTransactionsController(transactions: TransactionService) {
  return {
    list: handle(async (req, res) => {
      const query = parseQuery(transactionListQuerySchema, req.query);
      const page = await transactions.list(userIdOf(req), query);
      res.json({
        data: page.items,
        meta: { nextCursor: page.nextCursor, pendingReview: page.pendingReview },
      });
    }),
    get: handle(async (req, res) => {
      res.json({ data: await transactions.get(userIdOf(req), idParam(req)) });
    }),
    update: handle(async (req, res) => {
      const body = req.body as UpdateTransactionRequest;
      res.json({ data: await transactions.update(userIdOf(req), idParam(req), body) });
    }),
    remove: handle(async (req, res) => {
      await transactions.remove(userIdOf(req), idParam(req));
      res.status(204).end();
    }),
    applySimilar: handle(async (req, res) => {
      res.json({ data: await transactions.applySimilar(userIdOf(req), idParam(req)) });
    }),
  };
}

export function createReviewController(review: ReviewService) {
  return {
    list: handle(async (req, res) => {
      const page = await review.list(userIdOf(req), parseQuery(reviewListQuerySchema, req.query));
      res.json({ data: page.items, meta: { nextCursor: page.nextCursor } });
    }),
    resolve: handle(async (req, res) => {
      const { value } = req.body as ResolveReviewRequest;
      await review.resolve(userIdOf(req), idParam(req), value);
      res.status(204).end();
    }),
    dismiss: handle(async (req, res) => {
      await review.dismiss(userIdOf(req), idParam(req));
      res.status(204).end();
    }),
  };
}
