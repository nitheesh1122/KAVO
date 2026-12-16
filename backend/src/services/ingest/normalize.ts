import type { ColumnMapping, DateOrder, RowErrorCode } from '@kavo/shared';

import { parseAmountMinor, parseDrCr } from './amounts.js';
import { parseStatementDate } from './dates.js';
import { INGEST_LIMITS } from './limits.js';
import type { ParsedRow } from './parseCsv.js';

/** The structural kind from the sign alone (P5); D4 may override it only at ≥0.9. */
export type StructuralKind = 'income' | 'expense';

export interface NormalizedRow {
  line: number;
  /** UTC midnight of the posted date. */
  date: Date;
  /** As printed by the bank (whitespace-trimmed only) — never otherwise altered. */
  description: string;
  /** Signed integer paise: credit > 0, debit < 0. */
  amountMinor: number;
  structuralKind: StructuralKind;
}

export interface RowError {
  line: number;
  code: RowErrorCode;
  /** The mapped column the problem is in, when there is one. */
  column?: string;
}

export interface NormalizeResult {
  rows: NormalizedRow[];
  errors: RowError[];
}

/** Resolves a mapping's column names to cell indexes once per file. */
function indexer(headers: string[], mapping: ColumnMapping) {
  const at = (name: string | undefined) => (name === undefined ? -1 : headers.indexOf(name));
  return {
    date: at(mapping.date),
    description: at(mapping.description),
    amount: at(mapping.amount),
    debit: at(mapping.debit),
    credit: at(mapping.credit),
    drCr: at(mapping.drCr),
  };
}

type AmountOutcome =
  { ok: true; minor: number } | { ok: false; code: RowErrorCode; column?: string };

function rowAmount(
  cells: string[],
  idx: ReturnType<typeof indexer>,
  mapping: ColumnMapping,
): AmountOutcome {
  const cell = (i: number) => (i >= 0 ? (cells[i] ?? '') : '');

  if (idx.amount >= 0) {
    const parsed = parseAmountMinor(cell(idx.amount));
    if (!parsed.ok) {
      return parsed.reason === 'empty'
        ? {
            ok: false,
            code: 'AMOUNT_MISSING',
            ...(mapping.amount ? { column: mapping.amount } : {}),
          }
        : {
            ok: false,
            code: 'INVALID_AMOUNT',
            ...(mapping.amount ? { column: mapping.amount } : {}),
          };
    }
    if (idx.drCr < 0) return parsed;
    const side = parseDrCr(cell(idx.drCr));
    if (!side)
      return {
        ok: false,
        code: 'INVALID_DR_CR',
        ...(mapping.drCr ? { column: mapping.drCr } : {}),
      };
    const magnitude = Math.abs(parsed.minor);
    return { ok: true, minor: side === 'debit' ? -magnitude : magnitude };
  }

  // Separate debit/credit columns: exactly one side may carry a non-zero value.
  const sides: { minor: number; column: string | undefined }[] = [];
  for (const [i, column, sign] of [
    [idx.debit, mapping.debit, -1],
    [idx.credit, mapping.credit, 1],
  ] as const) {
    if (i < 0) continue;
    const parsed = parseAmountMinor(cell(i));
    if (!parsed.ok) {
      if (parsed.reason === 'invalid') {
        return { ok: false, code: 'INVALID_AMOUNT', ...(column ? { column } : {}) };
      }
      continue;
    }
    if (parsed.minor !== 0) sides.push({ minor: sign * Math.abs(parsed.minor), column });
  }
  if (sides.length > 1) return { ok: false, code: 'AMOUNT_BOTH_SIDES' };
  const [only] = sides;
  return only ? { ok: true, minor: only.minor } : { ok: false, code: 'AMOUNT_MISSING' };
}

/**
 * Applies a confirmed column mapping and date order to parsed rows. Every row
 * either becomes a NormalizedRow or a RowError with a reason code — no row is
 * ever dropped silently (AGENTS.md rule 9).
 */
export function normalizeRows(
  headers: string[],
  rows: ParsedRow[],
  mapping: ColumnMapping,
  dateOrder: DateOrder | null,
): NormalizeResult {
  const idx = indexer(headers, mapping);
  const out: NormalizeResult = { rows: [], errors: [] };

  for (const { line, cells } of rows) {
    const tooLong = cells.findIndex((c) => c.length > INGEST_LIMITS.maxCellChars);
    if (tooLong >= 0) {
      out.errors.push({
        line,
        code: 'CELL_TOO_LONG',
        ...(headers[tooLong] ? { column: headers[tooLong] } : {}),
      });
      continue;
    }
    if (cells.length < headers.length && cells.length <= Math.max(idx.date, idx.description)) {
      out.errors.push({ line, code: 'ROW_MALFORMED' });
      continue;
    }

    const date = parseStatementDate(cells[idx.date] ?? '', dateOrder);
    if (!date) {
      out.errors.push({ line, code: 'INVALID_DATE', column: mapping.date });
      continue;
    }

    const description = (cells[idx.description] ?? '').trim();
    if (!description) {
      out.errors.push({ line, code: 'DESCRIPTION_MISSING', column: mapping.description });
      continue;
    }

    const amount = rowAmount(cells, idx, mapping);
    if (!amount.ok) {
      out.errors.push({
        line,
        code: amount.code,
        ...(amount.column ? { column: amount.column } : {}),
      });
      continue;
    }
    if (amount.minor === 0) {
      out.errors.push({ line, code: 'AMOUNT_ZERO' });
      continue;
    }

    out.rows.push({
      line,
      date,
      description,
      amountMinor: amount.minor,
      structuralKind: amount.minor > 0 ? 'income' : 'expense',
    });
  }
  return out;
}
