/**
 * Money parsing to signed integer paise (§5, Tier A). Pure string arithmetic —
 * a value never passes through a floating-point number.
 *
 * Accepted: optional ₹ / Rs / Rs. / INR, Indian or Western digit grouping,
 * up to two decimals, a leading or trailing minus, parentheses for negatives,
 * and a trailing Cr / Dr marker (Dr → negative).
 */

export type AmountParse = { ok: true; minor: number } | { ok: false; reason: 'empty' | 'invalid' };

const SHAPE =
  /^(\()?\s*([+-])?\s*(?:₹|rs\.?|inr)?\s*([+-])?\s*(\d{1,3}(?:,\d{2,3})*|\d+)(?:\.(\d{1,2}))?\s*([+-])?\s*(\))?\s*(cr|dr)?\.?$/i;

export function parseAmountMinor(cell: string): AmountParse {
  const value = cell.trim();
  if (value === '' || value === '-') return { ok: false, reason: 'empty' };

  const m = SHAPE.exec(value);
  if (!m) return { ok: false, reason: 'invalid' };
  const [, open, lead, afterSymbol, whole = '', fraction = '', trail, close, marker] = m;
  if (Boolean(open) !== Boolean(close)) return { ok: false, reason: 'invalid' };

  const signs = [lead, afterSymbol, trail].filter(Boolean);
  if (signs.length > 1) return { ok: false, reason: 'invalid' };

  const paise = BigInt(whole.replace(/,/g, '')) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) return { ok: false, reason: 'invalid' };

  const negative = Boolean(open) || signs[0] === '-' || marker?.toLowerCase() === 'dr';
  const minor = Number(paise);
  return { ok: true, minor: negative && minor !== 0 ? -minor : minor };
}

/** Debit/credit indicator cells (structural column values, not descriptions). */
const DEBIT_MARKERS = new Set(['dr', 'd', 'debit', 'withdrawal', 'wdl']);
const CREDIT_MARKERS = new Set(['cr', 'c', 'credit', 'deposit', 'dep']);

export function parseDrCr(cell: string): 'debit' | 'credit' | null {
  const value = cell.trim().toLowerCase().replace(/\.$/, '');
  if (DEBIT_MARKERS.has(value)) return 'debit';
  if (CREDIT_MARKERS.has(value)) return 'credit';
  return null;
}
