import type { MappingField, RowErrorCode } from '@kavo/shared';

/**
 * Plain-language wording for the upload codes the API reports. Presentation
 * only: the codes themselves are decided on the server.
 */
export const FIELD_LABELS: Record<MappingField, { label: string; hint: string }> = {
  date: { label: 'Date', hint: 'When the transaction happened' },
  description: { label: 'Description', hint: 'The narration or remarks text' },
  amount: { label: 'Amount', hint: 'One column holding every amount' },
  debit: { label: 'Money out (debit)', hint: 'Withdrawals or debits' },
  credit: { label: 'Money in (credit)', hint: 'Deposits or credits' },
  drCr: { label: 'Dr/Cr indicator', hint: 'Optional — says whether each amount is DR or CR' },
  balance: { label: 'Balance', hint: 'Optional — the running balance' },
};

export const CONFIRMATION_COPY: Record<string, string> = {
  MAPPING_UNAVAILABLE:
    'Automatic column matching isn’t available right now, so please match the columns yourself.',
  MAPPING_UNCERTAIN:
    'We weren’t fully sure which column is which. Check our suggestions below and fix any that are wrong.',
  DATE_AMBIGUOUS:
    'Every date in this file could be read either way (for example 03/04 could be 3 April or 4 March). Tell us how your bank writes dates.',
  DATE_CONFLICTING:
    'The dates in this file don’t follow one consistent order. Tell us how your bank writes dates.',
};

export const FAILURE_COPY: Record<string, string> = {
  EMPTY_FILE: 'The file is empty.',
  NOT_TEXT: 'This doesn’t look like a CSV text file. Export your statement as CSV and try again.',
  NO_HEADER: 'We couldn’t find a header row with column names.',
  NO_DATA_ROWS: 'The file has column names but no transactions.',
  TOO_MANY_ROWS: 'The file has too many rows. Split it into smaller date ranges.',
  TOO_MANY_COLUMNS: 'The file has too many columns to be a bank statement.',
  NO_VALID_ROWS: 'None of the rows could be read with the columns chosen.',
  STAGING_EXPIRED: 'This upload waited too long for confirmation. Please upload the file again.',
  PROCESSING_ERROR: 'Something went wrong while importing. Please try again.',
};

export const ROW_ERROR_COPY: Record<RowErrorCode, string> = {
  INVALID_DATE: 'date could not be read',
  INVALID_AMOUNT: 'amount could not be read',
  AMOUNT_MISSING: 'no amount',
  AMOUNT_ZERO: 'amount is zero',
  AMOUNT_BOTH_SIDES: 'amount in both debit and credit',
  INVALID_DR_CR: 'Dr/Cr value not recognised',
  DESCRIPTION_MISSING: 'no description',
  CELL_TOO_LONG: 'a value is too long',
  ROW_MALFORMED: 'row has the wrong number of columns',
};

export const describeFailure = (code: string | null) =>
  (code && FAILURE_COPY[code]) ?? 'This file could not be imported.';
