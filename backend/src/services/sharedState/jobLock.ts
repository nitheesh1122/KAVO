import { randomUUID } from 'node:crypto';

import { JobLock } from '../../models/SharedCounter.js';
import { isDuplicateKey } from './digest.js';

/** Identifies this process as a lock owner. */
export const INSTANCE_ID: string = randomUUID();

/**
 * Leases a scheduled job to one instance (SCAL-1, A29). Returns true when this
 * instance holds the lease for the next `ttlMs`: it was free, had expired, or
 * was already ours. Another instance's live lease returns false, so the job
 * runs once per interval across the fleet.
 */
export async function acquireJobLock(
  name: string,
  ttlMs: number,
  { owner = INSTANCE_ID, now = new Date() }: { owner?: string; now?: Date } = {},
): Promise<boolean> {
  try {
    const doc = await JobLock.findOneAndUpdate(
      { _id: name, $or: [{ lockedUntil: { $lte: now } }, { owner }] },
      { $set: { owner, lockedUntil: new Date(now.getTime() + ttlMs) } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    return doc?.owner === owner;
  } catch (err) {
    // The upsert collided with a live lease held by another instance.
    if (isDuplicateKey(err)) return false;
    throw err;
  }
}
