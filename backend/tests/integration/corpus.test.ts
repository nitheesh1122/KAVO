/**
 * Runs every statement in docs/samples/ through the deterministic ingestion core
 * (decode → parse → date order → normalise → dedupe) and checks the results
 * against docs/samples/manifest.json. This is the Phase B "real bank CSVs import
 * correctly" gate for everything that doesn't involve Jev.
 */
import { readFileSync } from 'node:fs';

import { type ColumnMapping, columnMappingSchema } from '@kavo/shared';
import { describe, expect, it } from 'vitest';

import { detectDateOrder } from '../../src/services/ingest/dates.js';
import { decodeStatement } from '../../src/services/ingest/decode.js';
import { dedupeHash } from '../../src/services/ingest/dedupe.js';
import { normalizeRows } from '../../src/services/ingest/normalize.js';
import { headerFingerprint, parseStatement } from '../../src/services/ingest/parseCsv.js';

interface ManifestEntry {
  file: string;
  layout: string;
  encoding: string;
  dateFormat: string;
  mapping: ColumnMapping;
  dataRows: number;
  validRows: number;
  invalidRows: string[];
  totals: { creditMinor: number; debitMinor: number };
}

const SAMPLES = new URL('../../../docs/samples/', import.meta.url);
const manifest = JSON.parse(
  readFileSync(new URL('manifest.json', SAMPLES), 'utf8'),
) as ManifestEntry[];

function ingest(entry: ManifestEntry, confirmedOrder?: 'DD/MM/YYYY' | 'MM/DD/YYYY') {
  const decoded = decodeStatement(readFileSync(new URL(entry.file, SAMPLES)));
  if (!decoded.ok) throw new Error(`decode failed: ${decoded.code}`);
  const parsed = parseStatement(decoded.text);
  if (!parsed.ok) throw new Error(`parse failed: ${parsed.code}`);

  const mapping = columnMappingSchema.parse(entry.mapping);
  const dateIdx = parsed.headers.indexOf(mapping.date);
  const detection = detectDateOrder(parsed.rows.map((r) => r.cells[dateIdx] ?? ''));
  const order =
    detection.kind === 'proven'
      ? detection.order
      : detection.kind === 'not_needed'
        ? null
        : confirmedOrder;
  const normalized = normalizeRows(parsed.headers, parsed.rows, mapping, order ?? null);
  return { decoded, parsed, detection, normalized };
}

describe('sample corpus (docs/samples)', () => {
  it('has the shape §14 asks for', () => {
    expect(manifest.length).toBeGreaterThanOrEqual(8);
    expect(new Set(manifest.map((m) => m.layout)).size).toBeGreaterThanOrEqual(3);
    expect(manifest.filter((m) => !m.encoding.startsWith('utf-8')).length).toBeGreaterThanOrEqual(
      2,
    );
  });

  describe.each(manifest)('$file', (entry) => {
    const ambiguous = entry.file.startsWith('e-');

    it('decodes with the expected encoding and finds every data row', () => {
      const { decoded, parsed } = ingest(entry, ambiguous ? 'DD/MM/YYYY' : undefined);
      expect(decoded.encoding).toBe(entry.encoding === 'utf-8-bom' ? 'utf-8' : entry.encoding);
      expect(parsed.rows).toHaveLength(entry.dataRows);
      expect(parsed.headers).toContain(entry.mapping.date);
    });

    it('imports the valid rows and reports each invalid one with its reason', () => {
      const { normalized } = ingest(entry, ambiguous ? 'DD/MM/YYYY' : undefined);
      expect(normalized.rows).toHaveLength(entry.validRows);
      expect(normalized.errors.map((e) => e.code)).toEqual(entry.invalidRows);
      expect(normalized.rows.length + normalized.errors.length).toBe(entry.dataRows);
    });

    it('reconciles to the paise with the generator totals', () => {
      const { normalized } = ingest(entry, ambiguous ? 'DD/MM/YYYY' : undefined);
      const credit = normalized.rows
        .filter((r) => r.amountMinor > 0)
        .reduce((s, r) => s + r.amountMinor, 0);
      const debit = normalized.rows
        .filter((r) => r.amountMinor < 0)
        .reduce((s, r) => s + r.amountMinor, 0);
      expect({ creditMinor: credit, debitMinor: debit }).toEqual(entry.totals);
      expect(normalized.rows.every((r) => Number.isSafeInteger(r.amountMinor))).toBe(true);
    });
  });

  it('asks for confirmation when the date order cannot be proven (decision 16)', () => {
    const entry = manifest.find((m) => m.file === 'e-ambiguous-dates.csv');
    if (!entry) throw new Error('missing ambiguous sample');
    expect(ingest(entry).detection).toEqual({ kind: 'ambiguous' });
    // Without a confirmed order no numeric date is guessed: every row is reported.
    expect(ingest(entry).normalized.rows).toHaveLength(0);
  });

  it('proves the order for unambiguous numeric files', () => {
    const entry = manifest.find((m) => m.file === 'a-2026-10.csv');
    if (!entry) throw new Error('missing sample');
    expect(ingest(entry).detection).toEqual({ kind: 'proven', order: 'DD/MM/YYYY' });
  });

  it('finds exactly the 10 overlapping rows as duplicates', () => {
    const [oct, overlap] = ['a-2026-10.csv', 'a-2026-10-11-overlap.csv'].map((file) => {
      const entry = manifest.find((m) => m.file === file);
      if (!entry) throw new Error(`missing ${file}`);
      return new Set(ingest(entry).normalized.rows.map((r) => dedupeHash('user-1', r)));
    }) as [Set<string>, Set<string>];
    expect([...overlap].filter((h) => oct.has(h))).toHaveLength(10);
  });

  it('gives same-layout files the same mapping-cache fingerprint', () => {
    const fp = (file: string) => {
      const entry = manifest.find((m) => m.file === file);
      if (!entry) throw new Error(`missing ${file}`);
      return headerFingerprint(ingest(entry).parsed.headers);
    };
    expect(fp('b-2026-11.csv')).toBe(fp('b-2026-12.csv'));
    expect(fp('b-2026-11.csv')).not.toBe(fp('a-2026-10.csv'));
  });
});
