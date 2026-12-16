import type { DateOrder } from '@kavo/shared';

/**
 * Statement date parsing (Tier A: mechanical, no judgment). Shapes accepted:
 *   ISO        2026-11-03 (optionally followed by a time)
 *   month name 3 Nov 2026 · 03-Nov-2026 · 03-Nov-26 · 3 November 2026
 *   numeric    03/11/2026 · 03-11-26 · 3.11.2026  — day/month order from `order`
 * Two-digit years are 20YY. Every result is a real calendar date at UTC midnight.
 */

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const ISO = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/;
const NAMED = /^(\d{1,2})[\s\-/]+([A-Za-z]{3,9})[\s\-/,]+(\d{2}|\d{4})(?:\s.*)?$/;
const NUMERIC = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2}|\d{4})(?:\s.*)?$/;

function fullYear(y: string): number {
  return y.length === 2 ? 2000 + Number(y) : Number(y);
}

function utcDate(year: number, month: number, day: number): Date | null {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  // Reject rollovers such as 31 Feb → 3 Mar.
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day
    ? d
    : null;
}

function monthNumber(name: string): number | undefined {
  const key = name.toLowerCase();
  return MONTHS[key] ?? MONTHS[key.slice(0, 3)];
}

/** Parses one cell, or returns null. Numeric dates need the file's `order`. */
export function parseStatementDate(cell: string, order: DateOrder | null): Date | null {
  const value = cell.trim();

  const iso = ISO.exec(value);
  if (iso) return utcDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const named = NAMED.exec(value);
  if (named) {
    const month = monthNumber(named[2] ?? '');
    return month ? utcDate(fullYear(named[3] ?? ''), month, Number(named[1])) : null;
  }

  const numeric = NUMERIC.exec(value);
  if (numeric && order) {
    const [a, b] = [Number(numeric[1]), Number(numeric[2])];
    const [day, month] = order === 'DD/MM/YYYY' ? [a, b] : [b, a];
    return utcDate(fullYear(numeric[3] ?? ''), month, day);
  }
  return null;
}

export type DateOrderDetection =
  | { kind: 'not_needed' }
  | { kind: 'proven'; order: DateOrder }
  | { kind: 'ambiguous' }
  | { kind: 'conflicting' };

/**
 * Proves the day/month order of a file's numeric dates from the data itself: a
 * first part above 12 proves DD/MM, a second part above 12 proves MM/DD. If no
 * cell decides it, the order is ambiguous and the user confirms it (decision 16)
 * — it is never guessed. Files with only ISO or month-name dates need no order.
 */
export function detectDateOrder(cells: string[]): DateOrderDetection {
  let numeric = 0;
  let dayFirst = false;
  let monthFirst = false;
  for (const cell of cells) {
    const value = cell.trim();
    if (ISO.test(value) || NAMED.test(value)) continue;
    const m = NUMERIC.exec(value);
    if (!m) continue;
    numeric++;
    if (Number(m[1]) > 12) dayFirst = true;
    if (Number(m[2]) > 12) monthFirst = true;
  }
  if (numeric === 0) return { kind: 'not_needed' };
  if (dayFirst && monthFirst) return { kind: 'conflicting' };
  if (dayFirst) return { kind: 'proven', order: 'DD/MM/YYYY' };
  if (monthFirst) return { kind: 'proven', order: 'MM/DD/YYYY' };
  return { kind: 'ambiguous' };
}

/** `YYYY-MM-DD` of a UTC-midnight date (used in dedupe hashes and logs). */
export function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
