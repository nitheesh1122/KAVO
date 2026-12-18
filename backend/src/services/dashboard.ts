import type {
  CategoryTotal,
  DashboardBounds,
  DashboardRange,
  DashboardSummary,
  Insight,
  TrendPoint,
} from '@kavo/shared';
import { Types } from 'mongoose';

import { Transaction } from '../models/Transaction.js';

/**
 * Dashboard read model (§6, A20). All arithmetic is integer paise on the server
 * (§4: the client only formats). Income and expense exclude transfers; the
 * insight strip is deterministic arithmetic, never a judgment (decision 19).
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** Most category lines in the insight strip, after the overall spending line. */
const CATEGORY_INSIGHTS = 3;

const dayStart = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const monthStart = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

function dateFilter(range: DashboardRange): Record<string, Date> | undefined {
  if (!range.from && !range.to) return undefined;
  const date: Record<string, Date> = {};
  if (range.from) date.$gte = dayStart(range.from);
  if (range.to) date.$lte = dayStart(range.to);
  return date;
}

function baseMatch(userId: string, range: DashboardRange = {}) {
  const match: Record<string, unknown> = { userId: new Types.ObjectId(userId) };
  const date = dateFilter(range);
  if (date) match.date = date;
  return match;
}

/** Whole-percent change of a magnitude; integer arithmetic, rounded half away from zero. */
function percentChange(current: number, previous: number): number {
  const diff = (current - previous) * 100;
  const sign = diff < 0 ? -1 : 1;
  return sign * Math.floor((Math.abs(diff) + Math.floor(previous / 2)) / previous);
}

function describeChange(subject: string, pct: number, against: string): string {
  if (pct === 0) return `${subject} about the same as ${against}`;
  return `${subject} ${pct > 0 ? 'up' : 'down'} ${Math.abs(pct)}% vs ${against}`;
}

async function latestDate(userId: string): Promise<Date | null> {
  const latest = await Transaction.findOne({ userId }, { date: 1 }).sort({ date: -1 }).lean();
  return latest?.date ?? null;
}

/** Spending per category for one calendar month, as positive magnitudes in paise. */
async function monthSpend(userId: string, year: number, month: number) {
  const rows = await Transaction.aggregate<{ _id: string; total: number }>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        kind: 'expense',
        date: { $gte: monthStart(year, month), $lt: monthStart(year, month + 1) },
      },
    },
    { $group: { _id: '$category', total: { $sum: '$amountMinor' } } },
  ]);
  return new Map(rows.map((r) => [r._id, -r.total]));
}

async function monthIncome(userId: string, year: number, month: number): Promise<number> {
  const [row] = await Transaction.aggregate<{ total: number }>([
    {
      $match: {
        userId: new Types.ObjectId(userId),
        kind: 'income',
        date: { $gte: monthStart(year, month), $lt: monthStart(year, month + 1) },
      },
    },
    { $group: { _id: null, total: { $sum: '$amountMinor' } } },
  ]);
  return row?.total ?? 0;
}

const sumValues = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

export function createDashboardService() {
  return {
    async bounds(userId: string): Promise<DashboardBounds> {
      const [first, last] = await Promise.all([
        Transaction.findOne({ userId }, { date: 1 }).sort({ date: 1 }).lean(),
        latestDate(userId),
      ]);
      return {
        earliest: first?.date.toISOString() ?? null,
        latest: last?.toISOString() ?? null,
      };
    },

    async summary(userId: string, range: DashboardRange): Promise<DashboardSummary> {
      const rows = await Transaction.aggregate<{ _id: string; total: number; count: number }>([
        { $match: baseMatch(userId, range) },
        { $group: { _id: '$kind', total: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
      ]);
      const by = new Map(rows.map((r) => [r._id, r]));
      const income = by.get('income')?.total ?? 0;
      const expense = by.get('expense')?.total ?? 0;
      return {
        totalIncomeMinor: income,
        totalExpenseMinor: expense,
        netMinor: income + expense,
        transferNetMinor: by.get('transfer')?.total ?? 0,
        count: rows.reduce((n, r) => n + r.count, 0),
      };
    },

    async byCategory(userId: string, range: DashboardRange): Promise<CategoryTotal[]> {
      const rows = await Transaction.aggregate<{ _id: string; total: number }>([
        { $match: { ...baseMatch(userId, range), kind: 'expense' } },
        { $group: { _id: '$category', total: { $sum: '$amountMinor' } } },
        { $sort: { total: 1, _id: 1 } },
      ]);
      const all = rows.reduce((n, r) => n + r.total, 0);
      return rows.map((r) => ({
        category: r._id,
        totalMinor: r.total,
        shareBp: all === 0 ? 0 : Math.round((r.total * 10000) / all),
      }));
    },

    async trend(userId: string, months: number, to?: string): Promise<TrendPoint[]> {
      const anchor = to ? dayStart(to) : ((await latestDate(userId)) ?? new Date());
      const endYear = anchor.getUTCFullYear();
      const endMonth = anchor.getUTCMonth() + 1;
      const start = monthStart(endYear, endMonth - months + 1);
      const end = monthStart(endYear, endMonth + 1);

      const rows = await Transaction.aggregate<{
        _id: { y: number; m: number; kind: string };
        total: number;
      }>([
        {
          $match: {
            userId: new Types.ObjectId(userId),
            kind: { $in: ['income', 'expense'] },
            date: { $gte: start, $lt: end },
          },
        },
        {
          $group: {
            _id: { y: { $year: '$date' }, m: { $month: '$date' }, kind: '$kind' },
            total: { $sum: '$amountMinor' },
          },
        },
      ]);
      const key = (y: number, m: number, kind: string) => `${y}-${m}-${kind}`;
      const totals = new Map(rows.map((r) => [key(r._id.y, r._id.m, r._id.kind), r.total]));

      return Array.from({ length: months }, (_, i) => {
        const d = monthStart(start.getUTCFullYear(), start.getUTCMonth() + 1 + i);
        const year = d.getUTCFullYear();
        const month = d.getUTCMonth() + 1;
        return {
          year,
          month,
          incomeMinor: totals.get(key(year, month, 'income')) ?? 0,
          expenseMinor: totals.get(key(year, month, 'expense')) ?? 0,
        };
      });
    },

    /**
     * Deterministic strip (decision 19): the month's total spending and income
     * against the month before, then the categories whose spending moved the
     * most in rupees. Only categories present in both months get a percentage.
     */
    async insights(userId: string, month?: string): Promise<Insight[]> {
      let year: number;
      let m: number;
      if (month) {
        [year, m] = month.split('-').map(Number) as [number, number];
      } else {
        const latest = await latestDate(userId);
        if (!latest) return [];
        year = latest.getUTCFullYear();
        m = latest.getUTCMonth() + 1;
      }
      const prev = monthStart(year, m - 1);
      const prevYear = prev.getUTCFullYear();
      const prevMonth = prev.getUTCMonth() + 1;
      const against = MONTHS[prevMonth - 1] ?? 'last month';

      const [current, previous, incomeNow, incomeBefore] = await Promise.all([
        monthSpend(userId, year, m),
        monthSpend(userId, prevYear, prevMonth),
        monthIncome(userId, year, m),
        monthIncome(userId, prevYear, prevMonth),
      ]);

      const lines: Insight[] = [];
      const spendNow = sumValues(current);
      const spendBefore = sumValues(previous);
      if (spendBefore > 0) {
        const pct = percentChange(spendNow, spendBefore);
        lines.push({
          kind: 'spending_change',
          text: describeChange('Spending', pct, against),
          deltaPct: pct,
        });
      }
      if (incomeBefore > 0) {
        const pct = percentChange(incomeNow, incomeBefore);
        lines.push({
          kind: 'income_change',
          text: describeChange('Income', pct, against),
          deltaPct: pct,
        });
      }

      const moves = [...new Set([...current.keys(), ...previous.keys()])]
        .map((category) => ({
          category,
          now: current.get(category) ?? 0,
          before: previous.get(category) ?? 0,
        }))
        .filter((c) => c.now !== c.before)
        .sort(
          (a, b) =>
            Math.abs(b.now - b.before) - Math.abs(a.now - a.before) ||
            a.category.localeCompare(b.category),
        )
        .slice(0, CATEGORY_INSIGHTS);

      for (const c of moves) {
        if (c.before > 0) {
          const pct = percentChange(c.now, c.before);
          lines.push({
            kind: 'category_change',
            text: describeChange(c.category, pct, against),
            deltaPct: pct,
            category: c.category,
          });
        } else {
          lines.push({
            kind: 'category_new',
            text: `New spending on ${c.category} this month`,
            deltaPct: null,
            category: c.category,
          });
        }
      }
      return lines;
    },
  };
}

export type DashboardService = ReturnType<typeof createDashboardService>;
