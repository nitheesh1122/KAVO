import { createHash } from 'node:crypto';

import { JevDecision } from '../../models/JevDecision.js';
import { canonicalJson } from './cache.js';
import type { JevAnswers, JevState, JevUsage } from './types.js';

export interface DecisionRecord {
  source: 'app' | 'job';
  questionIds: string[];
  state: JevState;
  answers: JevAnswers;
  latencyMs: number;
  usage: JevUsage;
}

/** Lowest confidence across the answers — the number review/eval reports care about. */
function minConfidence(answers: JevAnswers): number | null {
  const values = Object.values(answers).flatMap((a) =>
    a.type === 'choice' || a.type === 'score' ? [a.confidence] : [],
  );
  return values.length ? Math.min(...values) : null;
}

/**
 * `jevdecisions` audit log (§5.9). The state is stored only as a SHA-256 digest;
 * no description, amount or identity is ever written here.
 */
export function createTelemetry() {
  return {
    async record(entry: DecisionRecord): Promise<void> {
      await JevDecision.create({
        source: entry.source,
        questionIds: entry.questionIds,
        stateDigest: createHash('sha256').update(canonicalJson(entry.state)).digest('hex'),
        answers: entry.answers,
        confidence: minConfidence(entry.answers),
        latencyMs: entry.latencyMs,
        usage: entry.usage,
      });
    },

    /** Spend since the start of the current UTC month — seeds the breaker at boot. */
    async monthSpendUsd(now = new Date()): Promise<number> {
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const [row] = await JevDecision.aggregate<{ total: number }>([
        { $match: { createdAt: { $gte: start } } },
        { $group: { _id: null, total: { $sum: '$usage.costUsd' } } },
      ]);
      return row?.total ?? 0;
    },
  };
}

export type Telemetry = ReturnType<typeof createTelemetry>;
