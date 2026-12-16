import { describe, expect, it } from 'vitest';

import { createBreaker, JevBreakerOpenError } from '../../src/services/jev/breaker.js';
import { cacheKey, canonicalJson } from '../../src/services/jev/cache.js';
import { createJevClient, JevUnavailableError } from '../../src/services/jev/client.js';
import { loadJevConfig } from '../../src/services/jev/config.js';
import { createDecisionLayer } from '../../src/services/jev/decisionLayer.js';
import {
  backoffDelayMs,
  bandFor,
  BREAKER,
  isRetryableStatus,
  meetsCutoff,
  RETRY,
} from '../../src/services/jev/policy.js';
import { kindQuestion, merchantQuestion, NEW_MERCHANT } from '../../src/services/jev/questions.js';
import { createLogger } from '../../src/config/logger.js';
import { buildLayer, fakeFetch } from '../helpers/jev.js';

const question = { kind: kindQuestion() };
const state = { description: 'SALARY CREDIT OCT', kindLabel: 'likely income' };

describe('policy (Tier C)', () => {
  it('bands D2 confidences at 0.85 / 0.6', () => {
    expect(bandFor('D2', 0.85)).toBe('act');
    expect(bandFor('D2', 0.84)).toBe('act_and_review');
    expect(bandFor('D2', 0.6)).toBe('act_and_review');
    expect(bandFor('D2', 0.59)).toBe('review');
  });

  it('uses the stricter 0.9 band for D1 and cutoff for D4', () => {
    expect(bandFor('D1', 0.89)).toBe('act_and_review');
    expect(meetsCutoff('D4', 0.89)).toBe(false);
    expect(meetsCutoff('D4', 0.9)).toBe(true);
    expect(meetsCutoff('D3', 0.8)).toBe(true);
  });

  it('backs off exponentially with a ceiling and retries only transient statuses', () => {
    expect([1, 2, 3, 4, 5].map(backoffDelayMs)).toEqual([500, 1000, 2000, 4000, 4000]);
    expect([408, 429, 500, 503, 529].every(isRetryableStatus)).toBe(true);
    expect([400, 401, 403, 404, 422].some(isRetryableStatus)).toBe(false);
  });
});

describe('loadJevConfig', () => {
  it('is unconfigured without a key', () => {
    expect(loadJevConfig({}).configured).toBe(false);
  });

  it('requires a budget and question-set version once a key is set', () => {
    expect(() => loadJevConfig({ TYPESAFE_API_KEY: 'k' })).toThrow(/JEV_MONTHLY_BUDGET_USD/);
    const config = loadJevConfig({
      TYPESAFE_API_KEY: 'k',
      JEV_MONTHLY_BUDGET_USD: '10',
      JEV_QUESTION_SET_VERSION: '1',
    });
    expect(config).toMatchObject({ configured: true, monthlyBudgetUsd: 10, timeoutMs: 8000 });
  });
});

describe('client', () => {
  const client = (replies: Parameters<typeof fakeFetch>[0]) => {
    const transport = fakeFetch(replies);
    const sleeps: number[] = [];
    const c = createJevClient({
      apiKey: 'secret-key',
      model: 'jev-latest',
      timeoutMs: 1000,
      fetch: transport.fetch,
      sleep: (ms) => {
        sleeps.push(ms);
        return Promise.resolve();
      },
    });
    return { c, transport, sleeps };
  };

  it('posts model/state/questions with a bearer key and maps usage', async () => {
    const { c, transport } = client([
      {
        kind: {
          type: 'choice',
          choice: 'income',
          confidence: 0.95,
          probabilities: { income: 0.95 },
        },
      },
    ]);
    const result = await c.ask(question, state);

    expect(transport.requests[0]?.url).toBe('https://api.typesafe.ai/v1/systemone');
    expect(transport.requests[0]?.headers.authorization).toBe('Bearer secret-key');
    expect(result.answers.kind).toMatchObject({ choice: 'income', confidence: 0.95 });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 2, costUsd: 0.001 });
  });

  it('retries transient failures with backoff, up to 3 attempts', async () => {
    const { c, transport, sleeps } = client([503, 'timeout', { kind: { type: 'noul', noul: 1 } }]);
    await expect(c.ask(question, state)).resolves.toBeDefined();
    expect(transport.requests).toHaveLength(RETRY.attempts);
    expect(sleeps).toEqual([500, 1000]);
  });

  it('gives up after 3 attempts with JevUnavailableError', async () => {
    const { c, transport } = client([529, 529, 529, 529]);
    const err = await c.ask(question, state).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JevUnavailableError);
    expect(err).toMatchObject({ reason: 'http', status: 529, attempts: 3 });
    expect(transport.requests).toHaveLength(3);
  });

  it('does not retry a rejected request (e.g. bad key)', async () => {
    const { c, transport } = client([401]);
    await expect(c.ask(question, state)).rejects.toMatchObject({ reason: 'http', status: 401 });
    expect(transport.requests).toHaveLength(1);
  });

  it('treats a malformed response as a failure, never as an answer', async () => {
    const { c } = client([{ kind: { type: 'choice', choice: 'income' } } as never]);
    await expect(c.ask(question, state)).rejects.toMatchObject({ reason: 'bad_response' });
  });
});

describe('breaker', () => {
  it('opens on the monthly cost cap and closes on month rollover', () => {
    let now = new Date('2026-12-15T00:00:00Z');
    const breaker = createBreaker({ monthlyBudgetUsd: 1, now: () => now });
    breaker.recordSuccess(0.6);
    expect(breaker.status()).toBe('closed');
    breaker.recordSuccess(0.5);
    expect(breaker.status()).toBe('open');
    expect(() => breaker.assertClosed()).toThrow(JevBreakerOpenError);

    now = new Date('2027-01-01T00:00:00Z');
    expect(breaker.status()).toBe('closed');
  });

  it('opens after consecutive failures; a success resets the count; reset() closes it', () => {
    const breaker = createBreaker({ monthlyBudgetUsd: 10 });
    for (let i = 0; i < BREAKER.consecutiveFailureLimit - 1; i++) breaker.recordFailure();
    breaker.recordSuccess(0);
    for (let i = 0; i < BREAKER.consecutiveFailureLimit - 1; i++) breaker.recordFailure();
    expect(breaker.status()).toBe('closed');
    breaker.recordFailure();
    expect(breaker.status()).toBe('open');
    breaker.reset();
    expect(breaker.status()).toBe('closed');
  });
});

describe('cache keys', () => {
  it('ignore object key order but change with model, version, questions or state', () => {
    expect(canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] })).toBe('{"a":[{"c":3,"d":2}],"b":1}');
    const base = cacheKey('m', 'v1', question, state);
    expect(
      cacheKey('m', 'v1', question, { kindLabel: state.kindLabel, description: state.description }),
    ).toBe(base);
    expect(cacheKey('m2', 'v1', question, state)).not.toBe(base);
    expect(cacheKey('m', 'v2', question, state)).not.toBe(base);
    expect(cacheKey('m', 'v1', { kind: merchantQuestion([]) }, state)).not.toBe(base);
    expect(cacheKey('m', 'v1', question, { ...state, description: 'other' })).not.toBe(base);
  });
});

describe('decision layer', () => {
  it('fails into the review path when unconfigured — no fallback answer', async () => {
    const layer = createDecisionLayer({
      config: { configured: false, model: 'jev-latest', timeoutMs: 1000 },
      logger: createLogger('silent'),
    });
    expect(layer.breakerStatus()).toBe('unconfigured');
    await expect(layer.decide({ source: 'job', questions: question, state })).rejects.toMatchObject(
      {
        reason: 'unconfigured',
      },
    );
  });

  it('records telemetry, caches answers and serves repeats from cache', async () => {
    const { layer, transport, telemetry } = buildLayer([{ kind: { type: 'noul', noul: 0.7 } }]);
    const first = await layer.decide({ source: 'job', questions: question, state });
    const second = await layer.decide({ source: 'job', questions: question, state });

    expect(first.fromCache).toBe(false);
    expect(second).toEqual({ answers: first.answers, fromCache: true, costUsd: 0 });
    expect(transport.requests).toHaveLength(1);
    expect(telemetry.records).toHaveLength(1);
    expect(telemetry.records[0]?.questionIds).toEqual(['kind']);
  });

  it('counts failures toward the breaker and stops calling once it opens', async () => {
    const replies = Array.from({ length: 100 }, () => 401);
    const { layer, transport } = buildLayer(replies);
    for (let i = 0; i < BREAKER.consecutiveFailureLimit; i++) {
      await expect(
        layer.decide({ source: 'job', questions: question, state: { description: `row ${i}x` } }),
      ).rejects.toBeInstanceOf(JevUnavailableError);
    }
    const sent = transport.requests.length;
    await expect(
      layer.decide({ source: 'job', questions: question, state: { description: 'another' } }),
    ).rejects.toBeInstanceOf(JevBreakerOpenError);
    expect(transport.requests).toHaveLength(sent);
    expect(layer.breakerStatus()).toBe('open');
  });

  it('offers `new` as a D3 option alongside existing keys', () => {
    const q = merchantQuestion(['metro-card']);
    expect(q.type === 'choice' && Object.keys(q.criteria)).toEqual(['metro-card', NEW_MERCHANT]);
  });
});
