import type { Category } from '@kavo/shared';

import type { JevQuestion } from './types.js';

/**
 * The single catalogue of every Jev question (plan §2, spec §7). Wording lives
 * here and nowhere else; any change to it must bump JEV_QUESTION_SET_VERSION.
 *
 * D2–D4 carry their first drafted wording (spec §14 task 1); evals validate it
 * (§12). D1, D5 and D6 are added with their phases.
 */

export const QUESTION_IDS = {
  category: 'category',
  merchant: 'merchant',
  kind: 'kind',
} as const;

/** Option meaning "none of the user's existing merchants" in D3. */
export const NEW_MERCHANT = 'new';

/**
 * D2 criteria: what each category covers (DECISIONS.md A7). Typed against the
 * shared list, so adding or renaming a category fails to compile until its
 * guidance exists here. No merchant names: the descriptions carry those.
 */
export const CATEGORY_GUIDANCE: Readonly<Record<Category, string>> = {
  'Food & Dining': 'Restaurants, cafes, bakeries and food-delivery orders.',
  Groceries:
    'Supermarkets, neighbourhood stores, vegetables, milk and quick-commerce grocery orders.',
  Transport: 'Fuel, cabs, autos, metro, buses, parking, tolls and vehicle servicing.',
  Shopping: 'Clothes, electronics, household items and online marketplace purchases.',
  'Bills & Utilities':
    'Electricity, water, cooking gas, mobile recharges and bills, broadband and DTH.',
  'Rent & Housing': 'Rent, society maintenance, home repairs and household services.',
  Health: 'Doctors, hospitals, pharmacies, diagnostic labs and health-insurance premiums.',
  Entertainment: 'Movies, streaming and other subscriptions, events, games and hobbies.',
  Travel: 'Flights, long-distance trains and buses, hotels and holidays.',
  Education: 'School or college fees, courses, coaching, books and exam fees.',
  'EMI & Loans': 'Loan EMIs, credit-card bill payments and other loan repayments.',
  Investments:
    'SIPs, mutual funds, stocks, fixed or recurring deposits and life-insurance premiums.',
  Income: 'Money received: salary, refunds, interest, dividends and cashback.',
  Other: 'Anything that reasonably fits none of the categories above.',
};

/**
 * D2 — category. Choice over the v1 categories + `Other`.
 */
export function categoryQuestion(
  categories: Readonly<Record<string, string>> = CATEGORY_GUIDANCE,
): JevQuestion {
  return {
    type: 'choice',
    instructions:
      'Classify one transaction from an Indian bank statement into exactly one spending ' +
      'category. You are given its description text exactly as printed by the bank, a ' +
      'structural label saying whether it looks like money in or money out, and, when known, ' +
      "a normalised merchant key. Treat the user's own past corrections in `examples` as the " +
      'strongest evidence for similar descriptions. UPI, NEFT, IMPS and card prefixes are ' +
      'payment rails, not categories. Choose Other only when no category reasonably fits.',
    criteria: { ...categories },
  };
}

/** D3 — merchant match. Choice over the user's existing merchant keys, or `new`. */
export function merchantQuestion(existingKeys: readonly string[]): JevQuestion {
  const criteria: Record<string, string> = {};
  for (const key of existingKeys) {
    criteria[key] = `The same merchant or payee as the existing key "${key}".`;
  }
  criteria[NEW_MERCHANT] = 'A merchant or payee that matches none of the existing keys.';
  return {
    type: 'choice',
    instructions:
      'Decide whether this bank-statement description refers to the same merchant or payee ' +
      'as one of the existing merchant keys. Ignore payment-rail prefixes, reference numbers, ' +
      'dates and branch or city suffixes; match on who was paid or who paid. Pick new when ' +
      'unsure rather than forcing a match.',
    criteria,
  };
}

/** D4 — kind. Asked for rows whose structural kind is ambiguous, and speculatively. */
export function kindQuestion(): JevQuestion {
  return {
    type: 'choice',
    instructions:
      'Decide what kind of transaction this bank-statement line is, from its description and ' +
      'the structural label derived from the statement columns. A transfer moves money between ' +
      "the user's own accounts or wallets (self transfers, credit-card bill payments, moving " +
      'money to savings or deposits); it is neither income nor spending.',
    criteria: {
      income: 'Money received from someone else: salary, refunds, interest, payments received.',
      expense: 'Money paid to someone else for goods, services, bills, fees or charges.',
      transfer: "Money moved between the user's own accounts, cards or wallets.",
    },
  };
}
