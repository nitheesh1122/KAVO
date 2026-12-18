/**
 * Presentation formatting only (§4: no client-side financial math beyond
 * formatting). Amounts arrive as signed integer paise; dividing by 100 here is
 * display, never stored or summed.
 */
const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `12450000` → `₹1,24,500.00` (always unsigned; direction is shown separately). */
export function formatInr(amountMinor: number): string {
  return inr.format(Math.abs(amountMinor) / 100);
}

export type Direction = 'credit' | 'debit' | 'zero';

export function directionOf(amountMinor: number): Direction {
  if (amountMinor > 0) return 'credit';
  if (amountMinor < 0) return 'debit';
  return 'zero';
}

const dateFmt = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Dates are stored at UTC midnight (§5), so they are always displayed in UTC. */
export function formatDate(iso: string | Date): string {
  return dateFmt.format(typeof iso === 'string' ? new Date(iso) : iso);
}

const inrCompact = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Chart axes: `8500000` → `₹85K`. Unsigned, like `formatInr`. */
export function formatInrCompact(amountMinor: number): string {
  return inrCompact.format(Math.abs(amountMinor) / 100);
}

const monthFmt = new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' });
const monthYearFmt = new Intl.DateTimeFormat('en-IN', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** `(2026, 10)` → `Oct`; with `long`, `October 2026`. */
export function formatMonth(year: number, month: number, long = false): string {
  const date = new Date(Date.UTC(year, month - 1, 1));
  return (long ? monthYearFmt : monthFmt).format(date);
}
