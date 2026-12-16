import { createHash } from 'node:crypto';

import { isoDay } from './dates.js';

/** Case- and spacing-insensitive form of a description, for duplicate detection only. */
export function normalizeDescription(description: string): string {
  return description.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Exact-duplicate key (§5.5): sha256(userId + date + amountMinor + normalised
 * description). Stored under a unique `{userId, dedupeHash}` index, so re-uploading
 * an overlapping statement can never double-count a transaction.
 */
export function dedupeHash(
  userId: string,
  row: { date: Date; amountMinor: number; description: string },
): string {
  return createHash('sha256')
    .update(
      [
        userId,
        isoDay(row.date),
        String(row.amountMinor),
        normalizeDescription(row.description),
      ].join('␟'),
    )
    .digest('hex');
}
