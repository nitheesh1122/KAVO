import type { JevState } from './types.js';

/**
 * Outbound privacy guard (decision 14, §9.6). Every state object is checked
 * before it can leave the server; a violation throws and the request is never
 * sent. Allow-list, not deny-list: a key is permitted only if a decision needs it.
 *
 * Keys are added here together with the decision that sends them (D1 in Phase B,
 * D5/D6 in Phase D), each reviewed against §9.6.
 */
export const ALLOWED_STATE_KEYS: ReadonlySet<string> = new Set([
  // D2/D3/D4 (row decisions): description text + labels Kavo derives itself.
  'transactions',
  'description',
  'kindLabel',
  'merchantKey',
  'existingMerchantKeys',
  'hasDebitCreditColumns',
  // D2 user corrections, fed back as examples: description + chosen category only.
  'examples',
  'category',
  // D1 column mapping: header names + sample rows masked by `maskSampleCell` (A8).
  'headers',
  'sampleRows',
  // D5 budget severity: category + ratios and day counts as text — never amounts.
  'budgets',
  'used',
  'monthProgress',
  'pace',
  'previousMonths',
  // D6 reminders: description + day counts and paid/unpaid facts — never amounts.
  'reminders',
  'dueIn',
  'paidThisCycle',
  'pastTiming',
  // D7 near-duplicates: descriptions and day gaps only — never the amount.
  'duplicateChecks',
  'candidates',
  'gap',
]);

const EMAIL_LIKE = /[^\s@]+@[^\s@]+\.[^\s@]+/;
/** A cell that is nothing but a money amount, e.g. `1,250.00`, `-499`, `₹ 12,000`, `Rs. 50`. */
const AMOUNT_LIKE = /^\s*[-+]?\s*(?:₹|rs\.?|inr)?\s*[-+]?\d[\d,]*(?:\.\d+)?\s*(?:cr|dr)?\s*$/i;

/** Contact handles inside a cell: emails, UPI-style `name@bank` handles, Indian mobile numbers. */
const CONTACT_IN_TEXT = /[^\s/|,;]+@[^\s/|,;]+|(?<!\d)[6-9]\d{9}(?!\d)/g;

/** Same shape as `EMAIL_LIKE`, for replacing every occurrence. */
const EMAIL_IN_TEXT = new RegExp(EMAIL_LIKE.source, 'g');

export const MASK = {
  amount: '<amount>',
  contact: '<contact>',
  empty: '<empty>',
  number: '<number>',
} as const;

/**
 * Masks a transaction description before it leaves the server (decision 14,
 * DECISIONS.md A26). Contact handles (emails, UPI `name@bank` handles, Indian
 * mobile numbers) become `<contact>`; a description that is nothing but a number
 * (a cheque or UTR reference) becomes `<number>`. Merchant words pass through so
 * Jev can still judge the row. Deterministic (Tier A), applied to every outbound
 * description (D2–D4, D6, D7 and correction examples).
 */
export function maskDescription(value: string): string {
  const masked = value.replace(CONTACT_IN_TEXT, MASK.contact).replace(EMAIL_IN_TEXT, MASK.contact);
  return AMOUNT_LIKE.test(masked) ? MASK.number : masked;
}

/**
 * Masks one CSV cell for the D1 sample rows (DECISIONS.md A8): a money-shaped
 * cell becomes `<amount>`, contact handles become `<contact>`, and an empty cell
 * becomes `<empty>`. Dates and description text pass through so Jev can still
 * recognise each column's shape. Deterministic (Tier A).
 */
export function maskSampleCell(value: string): string {
  const cell = value.trim();
  if (cell === '') return MASK.empty;
  if (AMOUNT_LIKE.test(cell)) return MASK.amount;
  return cell.replace(CONTACT_IN_TEXT, MASK.contact);
}

export class PrivacyViolationError extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`Jev payload blocked at "${path}": ${reason}`);
    this.name = 'PrivacyViolationError';
  }
}

/** Returns every violation in `state` (empty when the payload is safe to send). */
export function findPrivacyViolations(state: unknown): PrivacyViolationError[] {
  const found: PrivacyViolationError[] = [];

  const visit = (value: unknown, path: string) => {
    if (value === null || typeof value === 'boolean') return;
    if (typeof value === 'number' || typeof value === 'bigint') {
      found.push(new PrivacyViolationError(path, 'numbers are never sent'));
      return;
    }
    if (typeof value === 'string') {
      if (EMAIL_LIKE.test(value)) found.push(new PrivacyViolationError(path, 'email address'));
      if (AMOUNT_LIKE.test(value)) found.push(new PrivacyViolationError(path, 'amount-like value'));
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, i) => visit(item, `${path}[${i}]`));
      return;
    }
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        const childPath = path ? `${path}.${key}` : key;
        if (!ALLOWED_STATE_KEYS.has(key)) {
          found.push(new PrivacyViolationError(childPath, 'key is not on the allow-list'));
          continue;
        }
        visit(child, childPath);
      }
      return;
    }
    found.push(new PrivacyViolationError(path, `unsupported value (${typeof value})`));
  };

  if (typeof state !== 'object' || state === null || Array.isArray(state)) {
    return [new PrivacyViolationError('', 'state must be an object')];
  }
  visit(state, '');
  return found;
}

export function assertPrivacySafe(state: JevState): void {
  const [first] = findPrivacyViolations(state);
  if (first) throw first;
}
