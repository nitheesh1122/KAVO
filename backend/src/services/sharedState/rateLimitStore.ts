import type { ClientRateLimitInfo, Options, Store } from 'express-rate-limit';

import { RateLimitCounter } from '../../models/SharedCounter.js';
import { keyDigest, upsertOnce } from './digest.js';

/**
 * express-rate-limit store backed by MongoDB (SEC-3), so a limit holds across
 * every API instance instead of per process. One atomic upsert per request:
 * the window restarts when it has passed, otherwise the count goes up. Expired
 * windows are removed by the collection's TTL index.
 */
export class MongoRateLimitStore implements Store {
  windowMs = 60_000;
  readonly localKeys = false;

  constructor(readonly prefix: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  private id(key: string) {
    return keyDigest(`${this.prefix}:${key}`);
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const now = new Date();
    const live = { $gt: ['$resetAt', now] };
    const doc = await upsertOnce(() =>
      RateLimitCounter.collection.findOneAndUpdate(
        { _id: this.id(key) as never },
        [
          {
            $set: {
              count: { $cond: [live, { $add: ['$count', 1] }, 1] },
              resetAt: { $cond: [live, '$resetAt', new Date(now.getTime() + this.windowMs)] },
            },
          },
        ],
        { upsert: true, returnDocument: 'after' },
      ),
    );
    const count = typeof doc?.count === 'number' ? doc.count : 1;
    const resetAt = doc?.resetAt instanceof Date ? doc.resetAt : undefined;
    return { totalHits: count, resetTime: resetAt };
  }

  async decrement(key: string): Promise<void> {
    await RateLimitCounter.updateOne(
      { _id: this.id(key), resetAt: { $gt: new Date() }, count: { $gt: 0 } },
      { $inc: { count: -1 } },
    );
  }

  async resetKey(key: string): Promise<void> {
    await RateLimitCounter.deleteOne({ _id: this.id(key) });
  }
}
