/**
 * The v1 category set: 13 categories + `Other` (§1; names decided in
 * DECISIONS.md A7). This is product data shared by the API and the UI. The
 * guidance text Jev receives for each category is question wording and lives
 * in `backend/src/services/jev/questions.ts`, not here.
 *
 * Renaming or adding a category is a re-ask trigger: it must bump
 * JEV_QUESTION_SET_VERSION (plan §5).
 */
export const CATEGORIES = [
  'Food & Dining',
  'Groceries',
  'Transport',
  'Shopping',
  'Bills & Utilities',
  'Rent & Housing',
  'Health',
  'Entertainment',
  'Travel',
  'Education',
  'EMI & Loans',
  'Investments',
  'Income',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** The category a transaction keeps when no decision could be made (rule 9). */
export const OTHER_CATEGORY: Category = 'Other';
