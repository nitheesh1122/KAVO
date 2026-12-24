/** PERF-5 (DECISIONS.md A29): the yielding parser gives exactly the sync parser's result. */
import { describe, expect, it } from 'vitest';

import { decodeStatement } from '../../src/services/ingest/decode.js';
import { INGEST_LIMITS } from '../../src/services/ingest/limits.js';
import { parseStatement, parseStatementAsync } from '../../src/services/ingest/parseCsv.js';
import { manifest, sample } from '../helpers/samples.js';

const rowsOf = (n: number) =>
  Array.from({ length: n }, (_, i) => `2026-01-0${(i % 9) + 1},"Shop, ${i}",-${i + 1}.00`);

describe('parseStatementAsync', () => {
  it.each(manifest.map((m) => m.file))('matches the sync parser on %s', async (file) => {
    const decoded = decodeStatement(sample(file).buffer);
    if (!decoded.ok) throw new Error('decode failed');
    expect(await parseStatementAsync(decoded.text)).toEqual(parseStatement(decoded.text));
  });

  it.each([
    [
      'blank lines and quoted newlines',
      'Date,Description,Amount\n\n2026-01-01,"two\nlines",-5\n\n',
    ],
    ['no header', 'only-one-column\nx\n'],
    ['no data rows', 'Date,Description,Amount\n'],
    ['many rows across yields', `Date,Description,Amount\n${rowsOf(9_001).join('\n')}\n`],
    ['too many rows', `Date,Description,Amount\n${rowsOf(INGEST_LIMITS.maxRows + 5).join('\n')}\n`],
  ])('matches the sync parser with %s', async (_name, text) => {
    expect(await parseStatementAsync(text)).toEqual(parseStatement(text));
  });

  it('lets other work run while a large file parses', async () => {
    const text = `Date,Description,Amount\n${rowsOf(10_000).join('\n')}\n`;
    let ranDuringParse = false;
    const parsing = parseStatementAsync(text);
    setImmediate(() => {
      ranDuringParse = true;
    });
    const result = await parsing;
    expect(result.ok && result.rows).toHaveLength(10_000);
    expect(ranDuringParse).toBe(true);
  });
});
