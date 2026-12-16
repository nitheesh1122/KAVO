import { z } from 'zod';

/**
 * Canonical statement fields a CSV column can be mapped to (D1, spec §7).
 * `drCr` is the debit/credit indicator column that some banks pair with an
 * unsigned amount (DECISIONS.md A10).
 */
export const MAPPING_FIELDS = [
  'date',
  'description',
  'amount',
  'debit',
  'credit',
  'drCr',
  'balance',
] as const;
export type MappingField = (typeof MAPPING_FIELDS)[number];

/** Numeric date order, confirmed per file when the data can't prove it (decision 16, §5.4). */
export const DATE_ORDERS = ['DD/MM/YYYY', 'MM/DD/YYYY'] as const;
export const dateOrderSchema = z.enum(DATE_ORDERS);
export type DateOrder = z.infer<typeof dateOrderSchema>;

const column = z.string().trim().min(1).max(200);

/**
 * Which header feeds each field. Either one `amount` column (optionally with a
 * `drCr` indicator) or `debit`/`credit` columns, never both shapes at once.
 */
export const columnMappingSchema = z
  .object({
    date: column,
    description: column,
    amount: column.optional(),
    debit: column.optional(),
    credit: column.optional(),
    drCr: column.optional(),
    balance: column.optional(),
  })
  .superRefine((m, ctx) => {
    const split = Boolean(m.debit ?? m.credit);
    if (!m.amount && !split) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Choose an amount column, or debit and credit columns',
      });
    }
    if (m.amount && split) {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Use either one amount column or debit/credit columns, not both',
      });
    }
    if (m.drCr && !m.amount) {
      ctx.addIssue({
        code: 'custom',
        path: ['drCr'],
        message: 'A Dr/Cr column only works with a single amount column',
      });
    }
    const used = Object.values(m).filter((v): v is string => typeof v === 'string');
    if (new Set(used).size !== used.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['date'],
        message: 'Each column can be used for only one field',
      });
    }
  });
export type ColumnMapping = z.infer<typeof columnMappingSchema>;

/** Why a single row could not be imported. Reported to the user — never silently dropped. */
export const ROW_ERROR_CODES = [
  'INVALID_DATE',
  'INVALID_AMOUNT',
  'AMOUNT_MISSING',
  'AMOUNT_ZERO',
  'AMOUNT_BOTH_SIDES',
  'INVALID_DR_CR',
  'DESCRIPTION_MISSING',
  'CELL_TOO_LONG',
  'ROW_MALFORMED',
] as const;
export type RowErrorCode = (typeof ROW_ERROR_CODES)[number];

/** Why a whole file was rejected (batch `failureCode`). */
export const FILE_ERROR_CODES = [
  'EMPTY_FILE',
  'NOT_TEXT',
  'NO_HEADER',
  'NO_DATA_ROWS',
  'TOO_MANY_ROWS',
  'TOO_MANY_COLUMNS',
] as const;
export type FileErrorCode = (typeof FILE_ERROR_CODES)[number];
