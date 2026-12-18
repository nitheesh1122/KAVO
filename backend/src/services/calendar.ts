/**
 * UTC calendar arithmetic shared by budgets and reminders (Tier A). Dates are
 * stored at UTC midnight (§5), so every helper works on UTC days.
 */
export const DAY_MS = 24 * 60 * 60 * 1000;

export const utcDay = (d: Date) =>
  new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/** First instant of a month (month is 1–12; out-of-range values roll over). */
export const monthStart = (year: number, month: number) => new Date(Date.UTC(year, month - 1, 1));

/** The given day-of-month in a month, clamped to the month's length (31 → 30 or 28). */
export function dayInMonth(year: number, month: number, day: number): Date {
  const first = monthStart(year, month);
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth() + 1;
  return new Date(Date.UTC(y, m - 1, Math.min(day, daysInMonth(y, m))));
}

/** Moves a due date by whole months, keeping the original day where the month allows. */
export function addMonths(date: Date, months: number, anchorDay = date.getUTCDate()): Date {
  return dayInMonth(date.getUTCFullYear(), date.getUTCMonth() + 1 + months, anchorDay);
}

export const daysBetween = (from: Date, to: Date) =>
  Math.round((utcDay(to).getTime() - utcDay(from).getTime()) / DAY_MS);
