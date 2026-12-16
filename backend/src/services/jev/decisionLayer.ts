import type { Logger } from '../../config/logger.js';
import { type Breaker, type BreakerStatus, createBreaker } from './breaker.js';
import { type JevAnswerCache, cacheKey, createJevCache } from './cache.js';
import { createJevClient, type JevClient, JevUnavailableError } from './client.js';
import type { JevConfig } from './config.js';
import { createTelemetry, type Telemetry } from './telemetry.js';
import type { JevAnswers, JevQuestions, JevState } from './types.js';

export { JevBreakerOpenError } from './breaker.js';
export { JevUnavailableError } from './client.js';
export { PrivacyViolationError } from './privacy.js';

export interface DecideRequest {
  source: 'app' | 'job';
  questions: JevQuestions;
  state: JevState;
}

export interface DecideResult {
  answers: JevAnswers;
  fromCache: boolean;
}

interface Deps {
  config: JevConfig;
  logger: Logger;
  client?: JevClient;
  cache?: JevAnswerCache;
  telemetry?: Telemetry;
  breaker?: Breaker;
}

/**
 * The decision layer — the only public entry point to Jev (plan §6). Phase A
 * provides the plumbing every verb shares:
 *
 *   breaker check → cache → privacy-guarded client call (retries) → telemetry → cache
 *
 * Typed verbs (`mapColumns`, `categorizeRows`, `scoreBudgets`, `surfaceReminders`)
 * are added in Phases B–D on top of `decide`. Failures throw; callers leave the
 * decision unmade (`Other` + pending review, batch `degraded`). There is no
 * rule-based fallback, and none may be added (AGENTS.md rule 9).
 */
export function createDecisionLayer(deps: Deps) {
  const { config, logger } = deps;
  const client =
    deps.client ??
    (config.configured
      ? createJevClient({ apiKey: config.apiKey, model: config.model, timeoutMs: config.timeoutMs })
      : undefined);
  const cache = deps.cache ?? createJevCache();
  const telemetry = deps.telemetry ?? createTelemetry();
  const breaker =
    deps.breaker ??
    (config.configured ? createBreaker({ monthlyBudgetUsd: config.monthlyBudgetUsd }) : undefined);

  return {
    breakerStatus(): BreakerStatus {
      return breaker && client ? breaker.status() : 'unconfigured';
    },

    /** Restores this month's spend into the breaker after a restart. */
    async init(): Promise<void> {
      if (breaker) breaker.seedSpend(await telemetry.monthSpendUsd());
    },

    async decide(request: DecideRequest): Promise<DecideResult> {
      if (!config.configured || !client || !breaker) {
        throw new JevUnavailableError('unconfigured', 0);
      }

      const hash = cacheKey(
        config.model,
        config.questionSetVersion,
        request.questions,
        request.state,
      );
      const cached = await cache.get(hash);
      if (cached) return { answers: cached, fromCache: true };

      breaker.assertClosed();
      let result;
      try {
        result = await client.ask(request.questions, request.state);
      } catch (err) {
        if (err instanceof JevUnavailableError) breaker.recordFailure();
        throw err;
      }
      breaker.recordSuccess(result.usage.costUsd);

      // Bookkeeping must never turn a good answer into a failed decision.
      await Promise.all([
        cache.set(hash, config.questionSetVersion, result.answers, result.usage),
        telemetry.record({
          source: request.source,
          questionIds: Object.keys(request.questions),
          state: request.state,
          answers: result.answers,
          latencyMs: result.latencyMs,
          usage: result.usage,
        }),
      ]).catch((err: unknown) => {
        logger.warn(
          { err: err instanceof Error ? err.message : 'unknown' },
          'jev bookkeeping failed',
        );
      });

      return { answers: result.answers, fromCache: false };
    },
  };
}

export type DecisionLayer = ReturnType<typeof createDecisionLayer>;
