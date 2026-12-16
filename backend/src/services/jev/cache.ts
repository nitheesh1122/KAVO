import { createHash } from 'node:crypto';

import { JevCache } from '../../models/JevCache.js';
import { CACHE } from './policy.js';
import type { JevAnswers, JevQuestions, JevState, JevUsage } from './types.js';

/** Deterministic JSON: object keys sorted at every depth. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * `hash(model, questionSetVersion, canonical state + questions)` (plan §5).
 * Questions are part of the key so a wording change can never reuse an answer.
 */
export function cacheKey(
  model: string,
  questionSetVersion: string,
  questions: JevQuestions,
  state: JevState,
): string {
  return createHash('sha256')
    .update(canonicalJson({ model, questionSetVersion, questions, state }))
    .digest('hex');
}

/** Mongo-backed answer cache (30-day TTL) fronted by a small in-process LRU. */
export function createJevCache(options: { now?: () => Date } = {}) {
  const now = options.now ?? (() => new Date());
  const memory = new Map<string, { answers: JevAnswers; expiresAt: number }>();

  const remember = (hash: string, answers: JevAnswers, expiresAt: number) => {
    memory.delete(hash);
    memory.set(hash, { answers, expiresAt });
    if (memory.size > CACHE.memoryEntries) {
      const oldest = memory.keys().next().value;
      if (oldest !== undefined) memory.delete(oldest);
    }
  };

  return {
    async get(hash: string): Promise<JevAnswers | null> {
      const t = now().getTime();
      const hit = memory.get(hash);
      if (hit && hit.expiresAt > t) {
        remember(hash, hit.answers, hit.expiresAt);
        return hit.answers;
      }
      memory.delete(hash);

      const doc = await JevCache.findOne({ hash, expiresAt: { $gt: now() } }).lean();
      if (!doc) return null;
      const answers = doc.answers as JevAnswers;
      remember(hash, answers, doc.expiresAt.getTime());
      return answers;
    },

    async set(
      hash: string,
      questionSetVersion: string,
      answers: JevAnswers,
      usage: JevUsage,
    ): Promise<void> {
      const expiresAt = new Date(now().getTime() + CACHE.ttlMs);
      await JevCache.updateOne(
        { hash },
        { $set: { questionSetVersion, answers, usage, expiresAt } },
        { upsert: true },
      );
      remember(hash, answers, expiresAt.getTime());
    },
  };
}

export type JevAnswerCache = ReturnType<typeof createJevCache>;
