import { z } from 'zod';

import { backoffDelayMs, isRetryableStatus, RETRY } from './policy.js';
import { assertPrivacySafe } from './privacy.js';
import type { JevAnswers, JevQuestions, JevState, JevUsage } from './types.js';

/** TypeSafe System One endpoint (DECISIONS.md header). Only this module calls it. */
export const TYPESAFE_SYSTEMONE_URL = 'https://api.typesafe.ai/v1/systemone';

const probabilities = z.record(z.string(), z.number());
const answerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('noul'), noul: z.number().min(0).max(1) }),
  z.object({
    type: z.literal('choice'),
    choice: z.string(),
    confidence: z.number().min(0).max(1),
    probabilities,
  }),
  z.object({
    type: z.literal('score'),
    score: z.number(),
    confidence: z.number().min(0).max(1),
    probabilities,
  }),
  z.object({ type: z.literal('refusal') }),
]);

const responseSchema = z.object({
  model: z.string().optional(),
  answers: z.record(z.string(), answerSchema),
  usage: z
    .object({
      input_tokens: z.number().default(0),
      output_tokens: z.number().default(0),
      cost: z.number().default(0),
    })
    .default({ input_tokens: 0, output_tokens: 0, cost: 0 }),
});

export interface JevAskResult {
  answers: JevAnswers;
  usage: JevUsage;
  model: string;
  latencyMs: number;
}

export type JevFailureReason = 'unconfigured' | 'timeout' | 'network' | 'http' | 'bad_response';

/** The decision could not be made. Callers leave it unmade (review path) — never guess. */
export class JevUnavailableError extends Error {
  constructor(
    readonly reason: JevFailureReason,
    readonly attempts: number,
    readonly status?: number,
  ) {
    super(`Jev unavailable (${reason}${status ? ` ${status}` : ''}) after ${attempts} attempt(s)`);
    this.name = 'JevUnavailableError';
  }
}

export interface JevClientOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number) => Promise<void>;
  url?: string;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function createJevClient(options: JevClientOptions) {
  const doFetch = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? defaultSleep;
  const url = options.url ?? TYPESAFE_SYSTEMONE_URL;

  async function attempt(body: string): Promise<JevAskResult> {
    const started = Date.now();
    let res: Response;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          'content-type': 'application/json',
        },
        body,
        signal: AbortSignal.timeout(options.timeoutMs),
      });
    } catch (err) {
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      throw new JevUnavailableError(timedOut ? 'timeout' : 'network', 1);
    }
    if (!res.ok) throw new JevUnavailableError('http', 1, res.status);

    const parsed = responseSchema.safeParse(await res.json().catch(() => null));
    if (!parsed.success) throw new JevUnavailableError('bad_response', 1);
    return {
      answers: parsed.data.answers,
      usage: {
        inputTokens: parsed.data.usage.input_tokens,
        outputTokens: parsed.data.usage.output_tokens,
        costUsd: parsed.data.usage.cost,
      },
      model: parsed.data.model ?? options.model,
      latencyMs: Date.now() - started,
    };
  }

  return {
    /**
     * One batched System One call. The state passes the privacy guard first; the
     * body carries `model`, `state` and `questions` only — no user/session ids.
     */
    async ask(questions: JevQuestions, state: JevState): Promise<JevAskResult> {
      assertPrivacySafe(state);
      const body = JSON.stringify({ model: options.model, state, questions });

      let last: JevUnavailableError | undefined;
      for (let n = 1; n <= RETRY.attempts; n++) {
        try {
          return await attempt(body);
        } catch (err) {
          if (!(err instanceof JevUnavailableError)) throw err;
          last = new JevUnavailableError(err.reason, n, err.status);
          const retryable =
            err.reason === 'timeout' ||
            err.reason === 'network' ||
            (err.reason === 'http' && err.status !== undefined && isRetryableStatus(err.status));
          if (!retryable || n === RETRY.attempts) break;
          await sleep(backoffDelayMs(n));
        }
      }
      throw last ?? new JevUnavailableError('network', RETRY.attempts);
    },
  };
}

export type JevClient = ReturnType<typeof createJevClient>;
