import { createHash } from 'node:crypto';

/** Stable, non-reversible id for a shared-state key (no IP or email in clear). */
export const keyDigest = (key: string) => createHash('sha256').update(key).digest('hex');

/** True for MongoDB's duplicate-key error, which a racing upsert can raise once. */
export function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/** Runs an upsert, retrying once if another instance inserted the same key first. */
export async function upsertOnce<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    return run();
  }
}
