import { readFileSync } from 'node:fs';

import type { ColumnMapping } from '@kavo/shared';

import { decodeStatement } from '../../src/services/ingest/decode.js';
import { parseStatement } from '../../src/services/ingest/parseCsv.js';

export interface ManifestEntry {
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

export const manifest = JSON.parse(
  readFileSync(new URL('manifest.json', SAMPLES), 'utf8'),
) as ManifestEntry[];

export function sample(file: string): { entry: ManifestEntry; buffer: Buffer } {
  const entry = manifest.find((m) => m.file === file);
  if (!entry) throw new Error(`unknown sample ${file}`);
  return { entry, buffer: readFileSync(new URL(file, SAMPLES)) };
}

/** Header list of a sample as the parser sees it (used to key a fake D1). */
export function sampleHeaders(file: string): string[] {
  const decoded = decodeStatement(sample(file).buffer);
  if (!decoded.ok) throw new Error('decode failed');
  const parsed = parseStatement(decoded.text);
  if (!parsed.ok) throw new Error('parse failed');
  return parsed.headers;
}
