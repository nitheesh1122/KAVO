/**
 * The Kavo statement template (DECISIONS.md A21): a file whose header row is
 * exactly these columns is read without any questions. Users whose bank export
 * Kavo doesn't recognise can copy their rows into it.
 */
export const STATEMENT_TEMPLATE = {
  fileName: 'kavo-statement-template.csv',
  headers: ['Date', 'Description', 'Amount'],
  dateFormat: 'DD/MM/YYYY',
  rules: [
    'Date: day first, like 05/12/2026',
    'Description: the text from your statement',
    'Amount: plain numbers, with a minus sign for money going out (-450.00)',
  ],
} as const;
