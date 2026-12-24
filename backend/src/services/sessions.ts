import { isValidObjectId } from 'mongoose';

import { User } from '../models/User.js';

/**
 * ACC-1 (DECISIONS.md A26): decides whether an access token still belongs to a
 * live session. A token is current only while its user exists and its
 * `authVersion` matches the user's — so a password change or reset ends every
 * other device's access within the cache window, and a deleted account's tokens
 * stop at once.
 *
 * Lookups are cached for a few seconds (one `_id` read per user per window).
 * Changes made in this process call `forget` and take effect immediately; the
 * window only matters once there is more than one instance (SCAL-1).
 */
export const SESSION_CACHE = { ttlMs: 5_000, maxEntries: 10_000 } as const;

export function createSessionValidator(options: { now?: () => number } = {}) {
  const now = options.now ?? Date.now;
  /** userId → current authVersion, or null when the user no longer exists. */
  const cache = new Map<string, { version: number | null; at: number }>();

  async function currentVersion(userId: string): Promise<number | null> {
    const hit = cache.get(userId);
    if (hit && now() - hit.at < SESSION_CACHE.ttlMs) return hit.version;
    const user = isValidObjectId(userId)
      ? await User.findById(userId, { authVersion: 1 }).lean()
      : null;
    const version = user ? (user.authVersion ?? 0) : null;
    cache.delete(userId);
    cache.set(userId, { version, at: now() });
    if (cache.size > SESSION_CACHE.maxEntries) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    return version;
  }

  return {
    async isCurrent(userId: string, authVersion: number): Promise<boolean> {
      const version = await currentVersion(userId);
      return version !== null && version === authVersion;
    },
    /** Drops the cached state after this process changed the user's sessions. */
    forget(userId: string): void {
      cache.delete(userId);
    },
  };
}

export type SessionValidator = ReturnType<typeof createSessionValidator>;
