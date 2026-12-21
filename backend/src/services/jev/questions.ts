import type { Category, MappingField } from '@kavo/shared';

import type { JevQuestion } from './types.js';

/**
 * The single catalogue of every Jev question (plan §2, spec §7). Wording lives
 * here and nowhere else; any change to it must bump JEV_QUESTION_SET_VERSION.
 *
 * D1–D4 carry their first drafted wording (spec §14 task 1); evals validate it
 * (§12). D5 and D6 are added in Phase D.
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

/** Option meaning "no column holds this field" in D1. Parenthesised so no real header collides. */
export const NO_COLUMN = '(none)';

const D1_FIELD_INSTRUCTIONS: Readonly<Record<MappingField, string>> = {
  date: 'Which column holds the date each transaction happened? Prefer the transaction date over a value date when both exist.',
  description: 'Which column holds the transaction description (narration, remarks, particulars)?',
  amount:
    'Which single column holds the transaction amount, when the file uses one amount column (signed, or paired with a debit/credit indicator column)? Choose none when the file has separate debit and credit columns.',
  debit:
    'Which column holds money going out (withdrawals or debits), when the file has separate debit and credit columns? Choose none when amounts are in a single column.',
  credit:
    'Which column holds money coming in (deposits or credits), when the file has separate debit and credit columns? Choose none when amounts are in a single column.',
  drCr: 'Which column only says whether each row is a debit or a credit (for example DR or CR), used alongside a single amount column? Choose none when there is no such column.',
  balance:
    'Which column holds the running account balance after each transaction? Choose none when there is none.',
};

/**
 * D1 — column mapping. One Choice per canonical field; the options are the
 * file's headers plus `(none)`. State: `headers` and masked `sampleRows`.
 */
export function mappingQuestions(
  headers: readonly string[],
): Record<`map_${MappingField}`, JevQuestion> {
  const criteria: Record<string, string> = {};
  for (const header of headers) criteria[header] = `The column headed "${header}".`;
  criteria[NO_COLUMN] = 'No column in this file holds this.';

  const preamble =
    'You are mapping the columns of a bank statement exported as CSV by an Indian bank. ' +
    '`headers` lists the column names; `sampleRows` shows the first rows, with every money ' +
    'figure replaced by <amount>, contact details by <contact> and empty cells by <empty>. ';
  const out = {} as Record<`map_${MappingField}`, JevQuestion>;
  for (const [field, text] of Object.entries(D1_FIELD_INSTRUCTIONS) as [MappingField, string][]) {
    out[`map_${field}`] = { type: 'choice', instructions: preamble + text, criteria };
  }
  return out;
}

/**
 * D2–D4 fan-out (plan §2): one call carries the category, merchant and kind
 * questions for every row of a chunk. Each question names the row it is about;
 * the rows themselves are in the shared state as `transactions[i]`.
 */
export function rowQuestionIds(i: number) {
  return { category: `category_${i}`, merchant: `merchant_${i}`, kind: `kind_${i}` } as const;
}

function forRow(i: number, question: JevQuestion): JevQuestion {
  return {
    ...question,
    instructions: `Answer for transactions[${i}] only. ${question.instructions}`,
  };
}

export function rowQuestions(
  count: number,
  existingMerchantKeys: readonly string[],
): Record<string, JevQuestion> {
  const category = categoryQuestion();
  const merchant = merchantQuestion(existingMerchantKeys);
  const kind = kindQuestion();
  const out: Record<string, JevQuestion> = {};
  for (let i = 0; i < count; i++) {
    const ids = rowQuestionIds(i);
    out[ids.category] = forRow(i, category);
    out[ids.merchant] = forRow(i, merchant);
    out[ids.kind] = forRow(i, kind);
  }
  return out;
}

// ---- Phase D ---------------------------------------------------------------

/**
 * D5 — budget severity (plan §2). One Score and one Noul per budget, all in a
 * single call. State `budgets[i]` holds only ratios and day counts as text —
 * never amounts (decision 14).
 */
export const SEVERITY_CRITERIA = [
  'on_track: spending is comfortably within the limit for this point in the month.',
  'watch: spending is running a little ahead of the month; worth keeping an eye on.',
  'close: the limit is nearly used up, or will be well before the month ends.',
  'over: the limit has already been exceeded.',
] as const;

export function budgetQuestionIds(i: number) {
  return { severity: `severity_${i}`, willExceed: `will_exceed_${i}` } as const;
}

export function budgetQuestions(count: number): Record<string, JevQuestion> {
  const out: Record<string, JevQuestion> = {};
  for (let i = 0; i < count; i++) {
    const ids = budgetQuestionIds(i);
    out[ids.severity] = {
      type: 'score',
      instructions:
        `Answer for budgets[${i}] only. Rate how this monthly category budget is going. ` +
        'Weigh the share of the limit already used against how much of the month has passed, ' +
        'the current pace, and how the previous months ended. Spending well ahead of the ' +
        'calendar is more worrying than the same share late in the month.',
      criteria: [...SEVERITY_CRITERIA],
    };
    out[ids.willExceed] = {
      type: 'noul',
      instructions:
        `Answer for budgets[${i}] only. Will spending in this category go past the monthly ` +
        'limit before the month ends, judging from the share used so far, the days left, the ' +
        'pace and the previous months?',
      criteria: {
        true: 'The limit is likely to be exceeded this month (or already has been).',
        false: 'Spending is likely to stay within the limit this month.',
      },
    };
  }
  return out;
}

/**
 * D6 — reminder surfacing (plan §2). Per flagged bill: a Noul "surface it now?"
 * and a priority Score. State `reminders[i]` holds days to the due date, whether
 * a payment has already posted this cycle and past timing — no amounts.
 */
export const PRIORITY_CRITERIA = [
  'low: nothing needs doing yet.',
  'medium: worth a look soon.',
  'high: needs attention now, or a payment may be missed.',
] as const;

export function reminderQuestionIds(i: number) {
  return { dueSoon: `due_soon_${i}`, priority: `priority_${i}` } as const;
}

export function reminderQuestions(count: number): Record<string, JevQuestion> {
  const out: Record<string, JevQuestion> = {};
  for (let i = 0; i < count; i++) {
    const ids = reminderQuestionIds(i);
    out[ids.dueSoon] = {
      type: 'noul',
      instructions:
        `Answer for reminders[${i}] only. This is a monthly bill the user asked to be ` +
        'reminded about. Should it be shown to them now as due soon? Consider how close the ' +
        'due date is, whether this cycle has already been paid, and how punctually it was ' +
        'paid before. An already-paid bill normally does not need surfacing.',
      criteria: {
        true: 'Show it now: the bill is coming up and still needs paying.',
        false: 'Not now: it is far off, or this cycle is already paid.',
      },
    };
    out[ids.priority] = {
      type: 'score',
      instructions:
        `Answer for reminders[${i}] only. How urgent is this bill right now, from the days ` +
        'left before it is due, whether it is already paid this cycle and past timing?',
      criteria: [...PRIORITY_CRITERIA],
    };
  }
  return out;
}

/**
 * D7 — near-duplicate judgment (plan §2, decision 18). Code finds candidates
 * (same amount, within two days, different text); Jev decides whether the new
 * row is the same real payment as one of them. State `duplicateChecks[i]` holds
 * descriptions and day gaps only — the amount being equal is the reason it was
 * asked, and the amount itself is never sent.
 */
export const NOT_A_DUPLICATE = 'none';

export const duplicateOption = (k: number) => `c${k}`;

export function duplicateQuestionId(i: number) {
  return `duplicate_${i}`;
}

export function duplicateQuestions(
  candidateCounts: readonly number[],
): Record<string, JevQuestion> {
  const out: Record<string, JevQuestion> = {};
  candidateCounts.forEach((count, i) => {
    const criteria: Record<string, string> = {};
    for (let k = 0; k < count; k++) {
      criteria[duplicateOption(k)] =
        `The same real payment as duplicateChecks[${i}].candidates[${k}], recorded twice.`;
    }
    criteria[NOT_A_DUPLICATE] = 'A separate payment that only happens to have the same amount.';
    out[duplicateQuestionId(i)] = {
      type: 'choice',
      instructions:
        `Answer for duplicateChecks[${i}] only. A new bank-statement line has exactly the same ` +
        'amount as one or more earlier lines a day or two apart, but different description text. ' +
        'Is it the same payment recorded twice (for example the same transfer exported by two ' +
        'statements with different wording or reference numbers), or a genuinely separate payment ' +
        '(for example two similar purchases)? Choose none unless the descriptions clearly refer to ' +
        'the same payment.',
      criteria,
    };
  });
  return out;
}
