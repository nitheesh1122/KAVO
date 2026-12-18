import { type ColumnMapping, type DateOrder, STATEMENT_TEMPLATE } from '@kavo/shared';

/**
 * Preset statement layouts (DECISIONS.md A21), maintained by the Kavo team and
 * applied to every user. A preset is a declared file format, not a guess: it
 * matches only when the file's whole header row is identical (same columns, same
 * order, ignoring case and spacing). Partial or keyword matches are never made —
 * anything else goes to D1 or to the user, as before.
 *
 * To add a bank: take the exact header row from a real export, name the columns
 * it maps, and give the date order only if that bank always writes it one way.
 */
export interface StatementLayout {
  id: string;
  name: string;
  headers: readonly string[];
  mapping: ColumnMapping;
  /** Known date order; `null` lets the data prove it (or the user confirm it). */
  dateFormat: DateOrder | null;
}

export const STATEMENT_LAYOUTS: readonly StatementLayout[] = [
  {
    id: 'kavo-template',
    name: 'Kavo template',
    headers: STATEMENT_TEMPLATE.headers,
    mapping: { date: 'Date', description: 'Description', amount: 'Amount' },
    dateFormat: STATEMENT_TEMPLATE.dateFormat,
  },
];

const canonical = (header: string) => header.trim().toLowerCase().replace(/\s+/g, ' ');

/** The preset whose header row is exactly this one, if any. */
export function findLayout(headers: readonly string[]): StatementLayout | null {
  const wanted = headers.map(canonical);
  return (
    STATEMENT_LAYOUTS.find(
      (layout) =>
        layout.headers.length === wanted.length &&
        layout.headers.every((h, i) => canonical(h) === wanted[i]),
    ) ?? null
  );
}

/** The preset's mapping, renamed to the file's own spelling of each header. */
export function mappingFor(layout: StatementLayout, headers: readonly string[]): ColumnMapping {
  const byCanonical = new Map(headers.map((h) => [canonical(h), h]));
  const rename = (column: string | undefined) =>
    column === undefined ? undefined : (byCanonical.get(canonical(column)) ?? column);
  const entries = Object.entries(layout.mapping).map(([field, column]) => [field, rename(column)]);
  return Object.fromEntries(entries.filter(([, v]) => v !== undefined)) as ColumnMapping;
}
