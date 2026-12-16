import { createLogger } from '../../src/config/logger.js';
import { createBreaker } from '../../src/services/jev/breaker.js';
import type { JevAnswerCache } from '../../src/services/jev/cache.js';
import { createJevClient } from '../../src/services/jev/client.js';
import type { JevConfig } from '../../src/services/jev/config.js';
import { createDecisionLayer } from '../../src/services/jev/decisionLayer.js';
import type { Telemetry } from '../../src/services/jev/telemetry.js';
import type { JevAnswers } from '../../src/services/jev/types.js';

export const CONFIGURED: JevConfig = {
  configured: true,
  apiKey: 'test-key',
  model: 'jev-latest',
  timeoutMs: 1000,
  monthlyBudgetUsd: 5,
  questionSetVersion: 'test-1',
};

export interface CapturedRequest {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * Fake `fetch` that records every outbound Jev request and replies from a queue
 * (a status number, `'timeout'`, or an answers object). The privacy regression
 * tests assert on `requests`.
 */
export function fakeFetch(replies: (number | 'timeout' | JevAnswers)[] = []) {
  const requests: CapturedRequest[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    requests.push({
      url: String(input),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    const reply = replies.shift() ?? { q: { type: 'noul', noul: 0.9 } };
    if (reply === 'timeout') {
      return Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }));
    }
    if (typeof reply === 'number') return Promise.resolve(new Response('{}', { status: reply }));
    return Promise.resolve(
      Response.json({
        model: 'jev-1.13',
        answers: reply,
        usage: { input_tokens: 10, output_tokens: 2, cost: 0.001 },
      }),
    );
  };
  return { fetch, requests };
}

export function memoryCache(): JevAnswerCache & { store: Map<string, JevAnswers> } {
  const store = new Map<string, JevAnswers>();
  return {
    store,
    get: (hash) => Promise.resolve(store.get(hash) ?? null),
    set: (hash, _v, answers) => {
      store.set(hash, answers);
      return Promise.resolve();
    },
  };
}

export function memoryTelemetry(): Telemetry & { records: Parameters<Telemetry['record']>[0][] } {
  const records: Parameters<Telemetry['record']>[0][] = [];
  return {
    records,
    record: (entry) => {
      records.push(entry);
      return Promise.resolve();
    },
    monthSpendUsd: () => Promise.resolve(0),
  };
}

export function buildLayer(replies: Parameters<typeof fakeFetch>[0] = []) {
  const transport = fakeFetch(replies);
  const cache = memoryCache();
  const telemetry = memoryTelemetry();
  const breaker = createBreaker({ monthlyBudgetUsd: 5 });
  const client = createJevClient({
    apiKey: 'test-key',
    model: 'jev-latest',
    timeoutMs: 1000,
    fetch: transport.fetch,
    sleep: () => Promise.resolve(),
  });
  const layer = createDecisionLayer({
    config: CONFIGURED,
    logger: createLogger('silent'),
    client,
    cache,
    telemetry,
    breaker,
  });
  return { layer, transport, cache, telemetry, breaker };
}
