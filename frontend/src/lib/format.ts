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
