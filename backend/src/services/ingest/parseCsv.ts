import { createHash } from 'node:crypto';

import type { FileErrorCode } from '@kavo/shared';
import Papa from 'papaparse';

import { INGEST_LIMITS } from './limits.js';

export interface ParsedRow {
  /** 1-based line in the file where the row starts, for error reports. */
  line: number;
  cells: string[];
}

export type ParseResult =
  { ok: true; headers: string[]; rows: ParsedRow[] } | { ok: false; code: FileErrorCode };

/**
 * Header names must be unique and non-empty because a mapping refers to columns by
 * name: blanks become `Column 3`, repeats become `Amount (2)`.
 */
export function normalizeHeaders(raw: string[]): string[] {
  const seen = new Map<string, number>();
  return raw.map((cell, i) => {
    const base = cell.trim().replace(/\s+/g, ' ') || `Column ${i + 1}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base} (${n})`;
  });
}

const isBlank = (cells: string[]) => cells.every((cell) => cell.trim() === '');

/** Rows parsed between event-loop yields in `parseStatementAsync` (PERF-5). */
const PARSE_YIELD_EVERY = 2000;

/**
 * Collects papaparse records and applies the file-level rules. Shared by the
 * synchronous and the yielding parser so both give identical results.
 */
function createCollector(text: string) {
  const records: ParsedRow[] = [];
  let line = 1;
  let consumed = 0;
  /** Offset papaparse's cursor counts from: it restarts at 0 after a resume. */
  let base = 0;
  let tooMany = false;

  return {
    records,
    /** Call before resuming: papaparse then counts its cursor from here. */
    rebase(): void {
      base = consumed;
    },
    /** True once the row cap was hit and parsing was aborted. */
    aborted: () => tooMany,
    step(res: Papa.ParseStepResult<string[]>, handle: Papa.Parser): void {
      const cells = res.data;
      if (!isBlank(cells)) records.push({ line, cells });
      // The cursor sits just past this record; count the newlines it moved over.
      const cursor = base + res.meta.cursor;
      for (let i = consumed; i < cursor; i++) if (text[i] === '\n') line++;
      consumed = cursor;
      if (records.length > INGEST_LIMITS.maxRows + 1) {
        tooMany = true;
        handle.abort();
      }
    },
    finish(): ParseResult {
      if (tooMany) return { ok: false, code: 'TOO_MANY_ROWS' };
      const [header, ...rows] = records;
      if (!header || header.cells.filter((c) => c.trim() !== '').length < 2) {
        return { ok: false, code: 'NO_HEADER' };
      }
      if (header.cells.length > INGEST_LIMITS.maxColumns)
        return { ok: false, code: 'TOO_MANY_COLUMNS' };
      if (rows.length === 0) return { ok: false, code: 'NO_DATA_ROWS' };
      return { ok: true, headers: normalizeHeaders(header.cells), rows };
    },
  };
}

/**
 * Parses decoded statement text with papaparse (§3) in one streaming pass. The
 * first non-blank row is the header; blank lines are skipped. Hard caps (§9.4)
 * fail the whole file; per-row problems are left to normalisation so each one is
 * reported with a reason.
 */
export function parseStatement(text: string): ParseResult {
  const collector = createCollector(text);
  Papa.parse<string[]>(text, { step: (res, handle) => collector.step(res, handle) });
  return collector.finish();
}

/**
 * Same result as `parseStatement`, but pauses every 2,000 rows to let other
 * requests run (PERF-5): a 20 MB upload no longer blocks the API while it parses.
 */
export function parseStatementAsync(text: string): Promise<ParseResult> {
  const collector = createCollector(text);
  return new Promise((resolve, reject) => {
    try {
      Papa.parse<string[]>(text, {
        step: (res, handle) => {
          collector.step(res, handle);
          if (!collector.aborted() && collector.records.length % PARSE_YIELD_EVERY === 0) {
            handle.pause();
            setImmediate(() => {
              collector.rebase();
              handle.resume();
            });
          }
        },
        complete: () => resolve(collector.finish()),
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

/** Identifies a header layout regardless of case and spacing: the D1 mapping-cache key (§10.2). */
export function headerFingerprint(headers: string[]): string {
  const canonical = headers.map((h) => h.trim().toLowerCase().replace(/\s+/g, ' ')).join('␟');
  return createHash('sha256').update(canonical).digest('hex');
}
