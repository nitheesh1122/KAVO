import { REMINDER_PRIORITIES, type RemindersResponse, type ReminderView } from '@kavo/shared';
import { Types } from 'mongoose';

import { Transaction } from '../models/Transaction.js';
import { addMonths, DAY_MS, daysBetween, utcDay } from './calendar.js';
import { groupBy } from './concurrency.js';
import type { DecisionLayer, ReminderInput } from './jev/decisionLayer.js';

/** Earlier cycles whose payment timing D6 sees. */
const HISTORY_CYCLES = 3;
/**
 * A payment counts towards a past due date when it is within half a monthly
 * cycle of it — a window for matching rows, not a judgment about lateness.
 */
const MATCH_WINDOW_DAYS = 15;

/**
 * Reminders (§5: a read model over `transactions.isRecurringFlag`, no
 * collection). Monthly recurrence, due dates, "paid this cycle" and past timing
 * are arithmetic here (Tier A); whether to surface a bill now is D6's call.
 * When Jev is unavailable nothing is surfaced — every bill stays in "All".
 */
export function createReminderService(deps: {
  decisionLayer: Pick<DecisionLayer, 'surfaceReminders'>;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());

  return {
    async list(userId: string): Promise<RemindersResponse> {
      const owner = new Types.ObjectId(userId);
      const today = utcDay(now());
      const flagged = await Transaction.find({
        userId: owner,
        isRecurringFlag: true,
        recurringDueDate: { $ne: null },
      }).lean();
      if (flagged.length === 0) return { dueSoon: [], all: [], degraded: false };

      const earliest = await Transaction.findOne({ userId: owner }, { date: 1 })
        .sort({ date: 1 })
        .lean();

      // Each bill's cycle and the window of payments that can count towards it.
      const cycles = flagged.map((txn) => {
        const stored = txn.recurringDueDate as Date;
        const anchorDay = stored.getUTCDate();
        let next = utcDay(stored);
        for (let k = 1; next < today; k++) next = addMonths(stored, k, anchorDay);
        const previous = addMonths(next, -1, anchorDay);
        const windowStart = new Date(
          addMonths(previous, -HISTORY_CYCLES, anchorDay).getTime() - MATCH_WINDOW_DAYS * DAY_MS,
        );
        return { txn, anchorDay, next, previous, windowStart };
      });

      // PERF-4: one query for every bill's payments, split per merchant in memory.
      const earliestWindow = new Date(Math.min(...cycles.map((c) => c.windowStart.getTime())));
      const allPayments = await Transaction.find(
        {
          userId: owner,
          merchantKey: { $in: [...new Set(flagged.map((t) => t.merchantKey))] },
          kind: { $ne: 'income' },
          date: { $gte: earliestWindow, $lte: today },
        },
        { date: 1, merchantKey: 1 },
      ).lean();
      const paymentsByMerchant = groupBy(allPayments, (p) => p.merchantKey);

      const rows = cycles.map(({ txn, anchorDay, next, previous, windowStart }) => {
        const payments = (paymentsByMerchant.get(txn.merchantKey) ?? []).filter(
          (p) => p.date >= windowStart,
        );
        const paidThisCycle = payments.some((p) => p.date > previous && p.date <= today);

        const pastOffsets: (number | null)[] = [];
        for (let k = 0; k < HISTORY_CYCLES; k++) {
          const due = addMonths(previous, -k, anchorDay);
          if (earliest && due < earliest.date) break; // no data that far back
          const nearest = payments
            .map((p) => daysBetween(due, p.date))
            .filter((d) => Math.abs(d) <= MATCH_WINDOW_DAYS)
            .sort((a, b) => Math.abs(a) - Math.abs(b))[0];
          pastOffsets.push(nearest ?? null);
        }

        const view: ReminderView = {
          transactionId: String(txn._id),
          description: txn.description,
          category: txn.category,
          amountMinor: txn.amountMinor,
          nextDueDate: next.toISOString(),
          daysUntilDue: daysBetween(today, next),
          paidThisCycle,
          priority: null,
          surfaced: false,
        };
        const input: ReminderInput = {
          description: txn.description,
          category: txn.category,
          daysUntilDue: view.daysUntilDue,
          paidThisCycle,
          pastOffsets,
        };
        return { view, input };
      });

      const { decisions, stats } = await deps.decisionLayer.surfaceReminders(
        rows.map((r) => r.input),
      );
      const all = rows.map(({ view }, i) => {
        const decision = decisions[i];
        return decision
          ? { ...view, surfaced: decision.surfaced, priority: decision.priority }
          : view;
      });
      const rank = (r: ReminderView) => (r.priority ? REMINDER_PRIORITIES.indexOf(r.priority) : -1);

      return {
        // Priority only orders the list; the judgment is whether to surface (plan §2 D6).
        dueSoon: all
          .filter((r) => r.surfaced)
          .sort((a, b) => rank(b) - rank(a) || a.daysUntilDue - b.daysUntilDue),
        all: [...all].sort(
          (a, b) => a.daysUntilDue - b.daysUntilDue || a.description.localeCompare(b.description),
        ),
        degraded: stats.degraded,
      };
    },
  };
}

export type ReminderService = ReturnType<typeof createReminderService>;
