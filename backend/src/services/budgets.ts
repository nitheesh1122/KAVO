import type {
  BudgetStatus,
  BudgetStatusResponse,
  BudgetView,
  CreateBudgetRequest,
  UpdateBudgetRequest,
} from '@kavo/shared';
import { isValidObjectId, mongo, Types } from 'mongoose';

import { AppError } from '../errors.js';
import { Budget } from '../models/Budget.js';
import { Transaction } from '../models/Transaction.js';
import { daysInMonth, monthStart, utcDay } from './calendar.js';
import { monthlySpendByCategory } from './spending.js';
import type { BudgetInput, DecisionLayer } from './jev/decisionLayer.js';

const notFound = () => new AppError('NOT_FOUND', 404, 'Budget not found');

/** How many previous months D5 sees for each category (plan §2 "3-month history"). */
const HISTORY_MONTHS = 3;

type BudgetDoc = Awaited<ReturnType<typeof Budget.findOne>> & object;

function toView(b: {
  _id: unknown;
  category: string;
  limitMinor: number;
  isActive: boolean;
}): BudgetView {
  return {
    id: String(b._id),
    category: b.category,
    limitMinor: b.limitMinor,
    isActive: b.isActive,
  };
}

async function findOwned(userId: string, id: string): Promise<BudgetDoc> {
  if (!isValidObjectId(id)) throw notFound();
  const budget = await Budget.findOne({ _id: id, userId });
  if (!budget) throw notFound();
  return budget;
}

/** Integer percent, rounded half up; integer arithmetic on paise only. */
const percentOf = (part: number, whole: number) =>
  whole <= 0 ? 0 : Math.floor((part * 100 + Math.floor(whole / 2)) / whole);

export function createBudgetService(deps: {
  decisionLayer: Pick<DecisionLayer, 'scoreBudgets'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());

  return {
    async list(userId: string): Promise<BudgetView[]> {
      const docs = await Budget.find({ userId }).sort({ category: 1 }).lean();
      return docs.map(toView);
    },

    async create(userId: string, input: CreateBudgetRequest): Promise<BudgetView> {
      try {
        const doc = await Budget.create({ userId, ...input });
        return toView(doc);
      } catch (err) {
        if (err instanceof mongo.MongoServerError && err.code === 11000) {
          throw new AppError(
            'BUDGET_EXISTS',
            409,
            `You already have a budget for ${input.category}`,
          );
        }
        throw err;
      }
    },

    async update(userId: string, id: string, patch: UpdateBudgetRequest): Promise<BudgetView> {
      const budget = await findOwned(userId, id);
      if (patch.limitMinor !== undefined) budget.limitMinor = patch.limitMinor;
      if (patch.isActive !== undefined) budget.isActive = patch.isActive;
      await budget.save();
      return toView(budget);
    },

    async remove(userId: string, id: string): Promise<void> {
      const budget = await findOwned(userId, id);
      await budget.deleteOne();
    },

    /**
     * §3 flow D: the month's arithmetic here (Tier A), then ONE D5 call for all
     * active budgets. A missing or low-confidence rating keeps the last label for
     * the same month, marked stale; there is no local fallback.
     */
    async status(
      userId: string,
      query: { month?: number | undefined; year?: number | undefined },
    ): Promise<BudgetStatusResponse> {
      const owner = new Types.ObjectId(userId);
      const today = utcDay(now());
      let year = query.year;
      let month = query.month;
      if (year === undefined || month === undefined) {
        const latest = await Transaction.findOne({ userId: owner }, { date: 1 })
          .sort({ date: -1 })
          .lean();
        const anchor = latest?.date ?? today;
        year = anchor.getUTCFullYear();
        month = anchor.getUTCMonth() + 1;
      }

      const total = daysInMonth(year, month);
      const thisMonth = today.getUTCFullYear() === year && today.getUTCMonth() + 1 === month;
      const future = monthStart(year, month) > today;
      const daysElapsed = thisMonth ? today.getUTCDate() : future ? 0 : total;

      const budgets = await Budget.find({ userId: owner, isActive: true })
        .sort({ category: 1 })
        .lean();
      const empty = { year, month, daysElapsed, daysInMonth: total, budgets: [], degraded: false };
      if (budgets.length === 0) return empty;

      const spent = await monthlySpendByCategory(owner, year, month);
      const history = await Promise.all(
        Array.from({ length: HISTORY_MONTHS }, async (_, k) => {
          const d = monthStart(year, month - (k + 1));
          const y = d.getUTCFullYear();
          const m = d.getUTCMonth() + 1;
          const hasData = await Transaction.exists({
            userId: owner,
            date: { $gte: monthStart(y, m), $lt: monthStart(y, m + 1) },
          });
          return hasData ? await monthlySpendByCategory(owner, y, m) : null;
        }),
      );

      const inputs: BudgetInput[] = budgets.map((b) => {
        const used = spent.get(b.category) ?? 0;
        return {
          category: b.category,
          usedPct: percentOf(used, b.limitMinor),
          daysElapsed,
          daysInMonth: total,
          pacePct: daysElapsed === 0 ? 0 : percentOf(used * total, b.limitMinor * daysElapsed),
          previousPcts: history
            .filter((h): h is Map<string, number> => h !== null)
            .map((h) => percentOf(h.get(b.category) ?? 0, b.limitMinor)),
        };
      });
      const { decisions, stats } = await deps.decisionLayer.scoreBudgets(inputs);

      const statuses: BudgetStatus[] = [];
      const labelWrites: Parameters<typeof Budget.bulkWrite>[0] = [];
      for (const [i, b] of budgets.entries()) {
        const used = spent.get(b.category) ?? 0;
        const fresh = decisions[i] ?? null;
        const last =
          b.lastSeverity && b.lastSeverity.year === year && b.lastSeverity.month === month
            ? b.lastSeverity
            : null;
        // PERF-3/PERF-4: a read only writes when the label actually changed, and
        // every change goes out in one bulk write.
        const changed =
          fresh &&
          !(
            last &&
            last.label === fresh.label &&
            last.willExceed === fresh.willExceed &&
            last.confidence === fresh.confidence
          );
        if (fresh && changed) {
          labelWrites.push({
            updateOne: {
              filter: { _id: b._id, userId: owner },
              update: { $set: { lastSeverity: { ...fresh, year, month, at: new Date() } } },
            },
          });
        }
        statuses.push({
          ...toView(b),
          spentMinor: used,
          remainingMinor: b.limitMinor - used,
          pct: inputs[i]?.usedPct ?? 0,
          severity: fresh
            ? fresh
            : last
              ? { label: last.label, willExceed: last.willExceed, confidence: last.confidence }
              : null,
          stale: !fresh && last !== null,
        });
      }
      if (labelWrites.length > 0) await Budget.bulkWrite(labelWrites, { ordered: false });
      return { ...empty, budgets: statuses, degraded: stats.degraded };
    },
  };
}

export type BudgetService = ReturnType<typeof createBudgetService>;
