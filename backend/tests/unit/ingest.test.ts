import { describe, expect, it } from 'vitest';

import { parseAmountMinor, parseDrCr } from '../../src/services/ingest/amounts.js';
import { detectDateOrder, isoDay, parseStatementDate } from '../../src/services/ingest/dates.js';
import { decodeStatement } from '../../src/services/ingest/decode.js';
import { dedupeHash } from '../../src/services/ingest/dedupe.js';
import { normalizeRows } from '../../src/services/ingest/normalize.js';
import {
  headerFingerprint,
  normalizeHeaders,
  parseStatement,
} from '../../src/services/ingest/parseCsv.js';

describe('parseAmountMinor — integer paise, never floats', () => {
  it.each<[string, number]>([
    ['1250', 125_000],
    ['1250.5', 125_050],
    ['1250.05', 125_005],
    ['1,24,500.00', 12_450_000],
    ['124,500.00', 12_450_000],
    ['₹ 1,250.00', 125_000],
    ['Rs. 50', 5_000],
    ['INR 99.99', 9_999],
    ['-499.00', -49_900],
    ['499.00-', -49_900],
    ['(1,000.00)', -100_000],
    ['250.00 Dr', -25_000],
    ['250.00 CR', 25_000],
    ['+75', 7_500],
    ['0.10', 10],
    // 0.1 + 0.2 style float errors are impossible: 1234567.89 stays exact.
    ['12,34,567.89', 123_456_789],
  ])('%j → %d', (cell, minor) => {
    expect(parseAmountMinor(cell)).toEqual({ ok: true, minor });
  });

  it.each(['', '  ', '-'])('%j is empty', (cell) => {
    expect(parseAmountMinor(cell)).toEqual({ ok: false, reason: 'empty' });
  });

  it.each(['abc', '10.505', '1.2.3', '--5', '(5', '12,34,5', '5 Dr Cr', '1e5'])(
    '%j is invalid',
    (cell) => {
      expect(parseAmountMinor(cell)).toEqual({ ok: false, reason: 'invalid' });
    },
  );

  it('rejects values beyond the safe integer range', () => {
    expect(parseAmountMinor('999999999999999999')).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('parseDrCr', () => {
  it('reads indicator cells', () => {
    expect(['DR', 'Dr.', 'debit', 'D'].map(parseDrCr)).toEqual(Array(4).fill('debit'));
    expect(['CR', 'cr', 'Credit', 'C'].map(parseDrCr)).toEqual(Array(4).fill('credit'));
    expect(parseDrCr('maybe')).toBeNull();
  });
});

describe('parseStatementDate', () => {
  const day = (cell: string, order: 'DD/MM/YYYY' | 'MM/DD/YYYY' | null = null) => {
    const d = parseStatementDate(cell, order);
    return d ? isoDay(d) : null;
  };

  it('parses ISO and month-name dates without an order', () => {
    expect(day('2026-11-03')).toBe('2026-11-03');
    expect(day('2026-11-03 10:22:01')).toBe('2026-11-03');
    expect(day('3 Nov 2026')).toBe('2026-11-03');
    expect(day('03-Nov-26')).toBe('2026-11-03');
    expect(day('3 November 2026')).toBe('2026-11-03');
    expect(day('03 Sept 2026')).toBe('2026-09-03');
  });

  it('applies the confirmed order to numeric dates, and refuses to guess without one', () => {
    expect(day('03/11/2026', 'DD/MM/YYYY')).toBe('2026-11-03');
    expect(day('03/11/2026', 'MM/DD/YYYY')).toBe('2026-03-11');
    expect(day('03-11-26', 'DD/MM/YYYY')).toBe('2026-11-03');
    expect(day('3.11.2026', 'DD/MM/YYYY')).toBe('2026-11-03');
    expect(day('03/11/2026')).toBeNull();
  });

  it('returns UTC midnight', () => {
    expect(parseStatementDate('2026-11-03', null)?.toISOString()).toBe('2026-11-03T00:00:00.000Z');
  });

  it('rejects impossible or unparseable dates', () => {
    for (const cell of ['31 Feb 2026', '2026-13-01', '32/01/2026', 'yesterday', '', '3 Foo 2026']) {
      expect(day(cell, 'DD/MM/YYYY'), cell).toBeNull();
    }
  });
});

describe('detectDateOrder — proven or confirmed, never guessed', () => {
  it('proves DD/MM or MM/DD from a part above 12', () => {
    expect(detectDateOrder(['01/11/2026', '25/11/2026'])).toEqual({
      kind: 'proven',
      order: 'DD/MM/YYYY',
    });
    expect(detectDateOrder(['11/01/2026', '11/25/2026'])).toEqual({
      kind: 'proven',
      order: 'MM/DD/YYYY',
    });
  });

  it('reports ambiguity when every part is ≤ 12', () => {
    expect(detectDateOrder(['01/11/2026', '12/03/2026'])).toEqual({ kind: 'ambiguous' });
  });

  it('flags files that contradict themselves', () => {
    expect(detectDateOrder(['25/11/2026', '11/25/2026'])).toEqual({ kind: 'conflicting' });
  });

  it('needs no order for ISO or month-name dates', () => {
    expect(detectDateOrder(['2026-11-03', '3 Nov 2026'])).toEqual({ kind: 'not_needed' });
  });
});

describe('decodeStatement', () => {
  const text = 'Date,Amount\n2026-11-03,₹1\n';
  it('handles UTF-8, UTF-8 BOM, UTF-16 LE/BE (with and without BOM)', () => {
    const cases: [Buffer, string][] = [
      [Buffer.from(text, 'utf8'), 'utf-8'],
      [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text, 'utf8')]), 'utf-8'],
      [Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]), 'utf-16le'],
      [Buffer.from(text, 'utf16le'), 'utf-16le'],
      [Buffer.from(text, 'utf16le').swap16(), 'utf-16be'],
    ];
    for (const [buf, encoding] of cases) {
      expect(decodeStatement(buf)).toEqual({ ok: true, text, encoding });
    }
  });

  it('falls back to Windows-1252 for non-UTF-8 bytes', () => {
    const result = decodeStatement(Buffer.from('CAFÉ,1\n', 'latin1'));
    expect(result).toEqual({ ok: true, text: 'CAFÉ,1\n', encoding: 'windows-1252' });
  });

  it('rejects empty, PDF and binary files', () => {
    expect(decodeStatement(Buffer.alloc(0))).toEqual({ ok: false, code: 'EMPTY_FILE' });
    expect(decodeStatement(Buffer.from('%PDF-1.7 ...'))).toEqual({ ok: false, code: 'NOT_TEXT' });
    expect(decodeStatement(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x12]))).toEqual({
      ok: false,
      code: 'NOT_TEXT',
    });
  });
});

describe('parseStatement', () => {
  it('reads the header, skips blank lines and keeps real line numbers', () => {
    const result = parseStatement(
      'Date,Desc,Amount\r\n\r\n2026-11-01,"Tea, biscuits",10\r\n   \r\n2026-11-02,"Multi\nline",20\r\n2026-11-03,After,30\r\n',
    );
    expect(result.ok && result.headers).toEqual(['Date', 'Desc', 'Amount']);
    expect(result.ok && result.rows.map((r) => r.line)).toEqual([3, 5, 7]);
    expect(result.ok && result.rows[0]?.cells).toEqual(['2026-11-01', 'Tea, biscuits', '10']);
  });

  it('rejects files without a usable header or data', () => {
    expect(parseStatement('')).toEqual({ ok: false, code: 'NO_HEADER' });
    expect(parseStatement('just-one-column\n1\n')).toEqual({ ok: false, code: 'NO_HEADER' });
    expect(parseStatement('Date,Amount\n')).toEqual({ ok: false, code: 'NO_DATA_ROWS' });
  });

  it('enforces the column cap (§9.4)', () => {
    const wide = Array.from({ length: 65 }, (_, i) => `c${i}`).join(',');
    expect(parseStatement(`${wide}\n${wide}\n`)).toEqual({ ok: false, code: 'TOO_MANY_COLUMNS' });
  });

  it('makes header names unique and non-empty', () => {
    expect(normalizeHeaders(['Amount', ' ', 'Amount', '  Txn   Date '])).toEqual([
      'Amount',
      'Column 2',
      'Amount (2)',
      'Txn Date',
    ]);
  });

  it('fingerprints header layouts case- and spacing-insensitively', () => {
    expect(headerFingerprint(['Txn Date', 'Debit'])).toBe(
      headerFingerprint([' txn  date', 'DEBIT']),
    );
    expect(headerFingerprint(['Txn Date', 'Debit'])).not.toBe(
      headerFingerprint(['Debit', 'Txn Date']),
    );
  });
});

describe('normalizeRows', () => {
  const headers = ['Date', 'Narration', 'Debit', 'Credit'];
  const mapping = { date: 'Date', description: 'Narration', debit: 'Debit', credit: 'Credit' };
  const rows = (...r: string[][]) => r.map((cells, i) => ({ line: i + 2, cells }));

  it('produces signed paise, UTC dates and the structural kind', () => {
    const result = normalizeRows(
      headers,
      rows(['2026-11-01', 'SALARY', '', '85,000.00'], ['2026-11-02', ' TEA ', '20.00', '']),
      mapping,
      null,
    );
    expect(result.errors).toEqual([]);
    expect(
      result.rows.map((r) => [isoDay(r.date), r.description, r.amountMinor, r.structuralKind]),
    ).toEqual([
      ['2026-11-01', 'SALARY', 8_500_000, 'income'],
      ['2026-11-02', 'TEA', -2_000, 'expense'],
    ]);
  });

  it('reports every bad row with a reason instead of dropping it', () => {
    const result = normalizeRows(
      headers,
      rows(
        ['31 Feb 2026', 'A', '1.00', ''],
        ['2026-11-01', '', '1.00', ''],
        ['2026-11-01', 'B', 'abc', ''],
        ['2026-11-01', 'C', '1.00', '2.00'],
        ['2026-11-01', 'D', '', ''],
        ['2026-11-01', 'E', '0.00', ''],
        ['2026-11-01'],
      ),
      mapping,
      null,
    );
    expect(result.rows).toEqual([]);
    expect(result.errors.map((e) => [e.line, e.code])).toEqual([
      [2, 'INVALID_DATE'],
      [3, 'DESCRIPTION_MISSING'],
      [4, 'INVALID_AMOUNT'],
      [5, 'AMOUNT_BOTH_SIDES'],
      [6, 'AMOUNT_MISSING'],
      [7, 'AMOUNT_MISSING'],
      [8, 'ROW_MALFORMED'],
    ]);
  });

  it('takes the sign from a Dr/Cr indicator column', () => {
    const result = normalizeRows(
      ['Date', 'Remarks', 'Amount', 'Dr/Cr'],
      rows(
        ['2026-11-01', 'X', '1,250.00', 'DR'],
        ['2026-11-01', 'Y', '10.00', 'CR'],
        ['2026-11-01', 'Z', '5', '?'],
      ),
      { date: 'Date', description: 'Remarks', amount: 'Amount', drCr: 'Dr/Cr' },
      null,
    );
    expect(result.rows.map((r) => r.amountMinor)).toEqual([-125_000, 1_000]);
    expect(result.errors).toEqual([{ line: 4, code: 'INVALID_DR_CR', column: 'Dr/Cr' }]);
  });

  it('rejects over-long cells (§9.4)', () => {
    const result = normalizeRows(
      headers,
      rows(['2026-11-01', 'x'.repeat(2001), '1', '']),
      mapping,
      null,
    );
    expect(result.errors[0]?.code).toBe('CELL_TOO_LONG');
  });
});

describe('dedupeHash', () => {
  const row = {
    date: new Date('2026-11-01T00:00:00Z'),
    amountMinor: -2_000,
    description: 'UPI/1/TEA',
  };

  it('ignores case and spacing in the description', () => {
    expect(dedupeHash('u1', row)).toBe(dedupeHash('u1', { ...row, description: '  upi/1/tea ' }));
  });

  it('differs by user, date, amount or description', () => {
    const base = dedupeHash('u1', row);
    expect(dedupeHash('u2', row)).not.toBe(base);
    expect(dedupeHash('u1', { ...row, date: new Date('2026-11-02T00:00:00Z') })).not.toBe(base);
    expect(dedupeHash('u1', { ...row, amountMinor: 2_000 })).not.toBe(base);
    expect(dedupeHash('u1', { ...row, description: 'UPI/2/TEA' })).not.toBe(base);
  });
});
