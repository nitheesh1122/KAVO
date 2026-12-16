/**
 * The single source of the privacy wording (§9.6, decisions 14 and 15). The
 * pre-upload notice, the /app/privacy page and GET /me/privacy all render this
 * object, so the UI, the API and the docs cannot drift apart.
 *
 * Any change here is a change to a user-facing promise: it must match decision 14
 * (descriptions and derived labels only — never amounts, notes or identity).
 */
export const PRIVACY_NOTICE = {
  version: 2,
  processor: 'TypeSafe (Jev decision API)',
  headline: 'Only transaction descriptions leave Kavo — never your amounts or identity.',
  summary:
    'To categorise your transactions, Kavo sends the description text of each transaction to ' +
    'TypeSafe, an external decision service. Nothing that identifies you and no money amounts ' +
    'are ever sent.',
  sent: [
    'Transaction description text, exactly as it appears on your statement',
    'Category names, and labels Kavo derives itself (for example "likely expense")',
    'Column headings from your uploaded file',
    'A few example rows from your file, with all money figures and contact details blanked out, so Kavo can tell which column is which',
  ],
  neverSent: [
    'Amounts, balances or the size of any transaction',
    'Your name, email address or account identifiers',
    'Notes you add',
    'Your bank login — Kavo never asks for it',
  ],
  retention: [
    'Cached decision answers are deleted automatically after 30 days.',
    'Decision audit records keep only a one-way fingerprint of what was asked, and are deleted after 90 days.',
    'Deleting your account removes your data and your identity from every record Kavo holds.',
  ],
} as const;

export type PrivacyNotice = typeof PRIVACY_NOTICE;
