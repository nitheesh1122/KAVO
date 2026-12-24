import { maskDescription } from './privacy.js';
import type { BudgetInput, ReminderInput } from './decisionTypes.js';

/*
 * How decision inputs are worded for Jev (SMELL-3: split out of
 * decisionLayer.ts). Deterministic text only: ratios, day counts and masked
 * descriptions, never amounts (decision 14).
 */

/** Percentages are rounded to the nearest 5 before they leave, so they are coarse ratios. */
const roundTo5 = (n: number) => Math.round(n / 5) * 5;
const pctText = (n: number) => `${roundTo5(n)}% of the monthly limit`;

export function budgetState(b: BudgetInput) {
  return {
    category: b.category,
    used: `${pctText(b.usedPct)} used`,
    monthProgress: `${b.daysElapsed} of ${b.daysInMonth} days of the month have passed`,
    pace: `at this pace the month would end at about ${pctText(b.pacePct)}`,
    previousMonths:
      b.previousPcts.length === 0
        ? ['no earlier months with this budget']
        : b.previousPcts.map((p, i) => `${i + 1} month(s) ago: ${pctText(p)}`),
  };
}

function dueText(days: number): string {
  if (days === 0) return 'due today';
  return days === 1 ? 'due tomorrow' : `due in ${days} days`;
}

function timingText(offset: number | null, i: number): string {
  const when = `${i + 1} cycle(s) ago`;
  if (offset === null) return `${when}: no payment found`;
  if (offset === 0) return `${when}: paid on the due date`;
  return offset < 0
    ? `${when}: paid ${-offset} day(s) early`
    : `${when}: paid ${offset} day(s) late`;
}

export function reminderState(r: ReminderInput) {
  return {
    description: maskDescription(r.description),
    category: r.category,
    dueIn: dueText(r.daysUntilDue),
    paidThisCycle: r.paidThisCycle
      ? 'a payment to this merchant has already posted this cycle'
      : 'no payment to this merchant has posted yet this cycle',
    pastTiming: r.pastOffsets.length === 0 ? ['no earlier cycles'] : r.pastOffsets.map(timingText),
  };
}

export const gapText = (days: number) =>
  days === 0 ? 'same day' : days === 1 ? '1 day apart' : `${days} days apart`;

export const kindLabel = (kind: 'income' | 'expense') =>
  kind === 'income' ? 'likely income' : 'likely expense';
