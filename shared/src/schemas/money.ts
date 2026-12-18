import { z } from 'zod';

/**
 * Money is a signed integer number of paise (§5): credit > 0, debit < 0.
 * Floating-point monetary values are rejected outright.
 */
export const amountMinorSchema = z.int();

const RUPEES_TEXT = /^(\d{1,13})(?:\.(\d{1,2}))?$/;

/**
 * Parses what a person types as an unsigned rupee amount ("1,24,500.5") into
 * integer paise, using integer arithmetic only. Returns null for anything that
 * is not a plain positive amount with at most two decimals.
 */
export function rupeesTextToPaise(text: string): number | null {
  const match = RUPEES_TEXT.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(2, '0'));
  const paise = whole * 100 + fraction;
  return Number.isSafeInteger(paise) && paise > 0 ? paise : null;
}

/** Integer paise → unsigned editable text ("124500.50"), by string operations only. */
export function paiseToRupeesText(amountMinor: number): string {
  const digits = String(Math.abs(Math.trunc(amountMinor))).padStart(3, '0');
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}
