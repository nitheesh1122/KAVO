/** Hard caps for an uploaded statement (§9.4). Deterministic security policy (Tier A). */
export const INGEST_LIMITS = {
  maxRows: 50_000,
  maxColumns: 64,
  maxCellChars: 2_000,
  /** Row errors kept on the batch for display; the count is always complete. */
  storedRowErrors: 20,
  /** Sample rows shown to D1 (after masking). */
  mappingSampleRows: 5,
} as const;
