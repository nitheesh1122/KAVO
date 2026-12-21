import { createLogger } from '../../src/config/logger.js';
import { createBreaker } from '../../src/services/jev/breaker.js';
import type { JevAnswerCache } from '../../src/services/jev/cache.js';
import { createJevClient } from '../../src/services/jev/client.js';
import type { JevConfig } from '../../src/services/jev/config.js';
import { createDecisionLayer } from '../../src/services/jev/decisionLayer.js';
import type { Telemetry } from '../../src/services/jev/telemetry.js';
import { PRIORITY_CRITERIA, SEVERITY_CRITERIA } from '../../src/services/jev/questions.js';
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

export interface ScriptedJevOptions {
  /** Header list (joined by `|`) → the correct mapping D1 should answer with. */
  mappings: Map<string, Record<string, string>>;
  /** D5 confidence for every severity answer (default 0.9 → a fresh label). */
  severityConfidence?: number;
  /** Monthly cost cap for the breaker (default 100 USD, effectively unlimited). */
  monthlyBudgetUsd?: number;
  /** D1 confidence for every field (default 0.95 → auto). */
  mappingConfidence?: number;
}

/**
 * A fake TypeSafe that answers whatever questions it is sent, deterministically:
 * D1 from a known mapping table; D2 cycles high/medium/low confidence by row
 * index; D3 always says `new`; D4 says `transfer` for self transfers, else
 * agrees with the structural label. Every request is captured for the privacy
 * tests.
 */
export function scriptedJev(options: ScriptedJevOptions) {
  const requests: CapturedRequest[] = [];
  const fetch: typeof globalThis.fetch = (input, init) => {
    const body = JSON.parse(String(init?.body)) as {
      state: Record<string, unknown>;
      questions: Record<string, { criteria: Record<string, string> }>;
    };
    requests.push({
      url: String(input),
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      body: body as unknown as Record<string, unknown>,
    });

    const answers: JevAnswers = {};
    const choice = (value: string, confidence: number) => ({
      type: 'choice' as const,
      choice: value,
      confidence,
      probabilities: { [value]: confidence },
    });
    const headers = (body.state.headers as string[] | undefined)?.join('|');
    const mapping = headers ? options.mappings.get(headers) : undefined;
    const rows = (body.state.transactions as { description: string; kindLabel: string }[]) ?? [];

    // Phase D (test-only stand-ins for Jev's judgment, read from the text state).
    const budgets =
      (body.state.budgets as { used: string; monthProgress: string; pace: string }[]) ?? [];
    const reminders = (body.state.reminders as { dueIn: string; paidThisCycle: string }[]) ?? [];
    const firstNumber = (text: string | undefined) => Number(/\d+/.exec(text ?? '')?.[0] ?? 0);
    const score = (criteria: readonly string[], level: number, confidence: number) => ({
      type: 'score' as const,
      score: level,
      confidence,
      probabilities: { [criteria[level] ?? '']: confidence },
    });
    const daysUntil = (dueIn: string) =>
      dueIn === 'due today' ? 0 : dueIn === 'due tomorrow' ? 1 : firstNumber(dueIn);

    const dupChecks =
      (body.state.duplicateChecks as {
        description: string;
        candidates: { description: string }[];
      }[]) ?? [];
    const words = (text: string) =>
      text
        .replace(/[\d/|_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();

    for (const id of Object.keys(body.questions)) {
      const dup = /^duplicate_(\d+)$/.exec(id);
      if (dup) {
        // Test stand-in: the same payment when the words match once numbers are removed.
        const check = dupChecks[Number(dup[1])];
        const k =
          check?.candidates.findIndex((c) => words(c.description) === words(check.description)) ??
          -1;
        answers[id] = k >= 0 ? choice(`c${k}`, 0.95) : choice('none', 0.9);
        continue;
      }
      const phaseD = /^(severity|will_exceed|due_soon|priority)_(\d+)$/.exec(id);
      if (phaseD) {
        const [, q, n] = phaseD;
        const i = Number(n);
        if (q === 'severity') {
          const b = budgets[i];
          const used = firstNumber(b?.used);
          const [elapsed = 0, total = 1] = (b?.monthProgress.match(/\d+/g) ?? []).map(Number);
          const expected = (elapsed / total) * 100;
          const level = used >= 100 ? 3 : used >= 85 ? 2 : used > expected + 10 ? 1 : 0;
          answers[id] = score(SEVERITY_CRITERIA, level, options.severityConfidence ?? 0.9);
        } else if (q === 'will_exceed') {
          answers[id] = { type: 'noul', noul: firstNumber(budgets[i]?.pace) > 100 ? 0.9 : 0.1 };
        } else {
          const r = reminders[i];
          const days = daysUntil(r?.dueIn ?? '');
          const paid = r?.paidThisCycle.startsWith('a payment') ?? false;
          if (q === 'due_soon') {
            answers[id] = { type: 'noul', noul: !paid && days <= 7 ? 0.9 : 0.2 };
          } else {
            const level = paid || days > 7 ? 0 : days <= 3 ? 2 : 1;
            answers[id] = score(PRIORITY_CRITERIA, level, 0.9);
          }
        }
        continue;
      }
      const [kind, suffix] = id.split(/_(.+)/) as [string, string];
      if (kind === 'map') {
        answers[id] = choice(mapping?.[suffix] ?? '(none)', options.mappingConfidence ?? 0.95);
      } else if (kind === 'category') {
        const i = Number(suffix);
        const [category, confidence] = (
          [
            ['Food & Dining', 0.95],
            ['Shopping', 0.7],
            ['Transport', 0.4],
          ] as const
        )[i % 3] ?? ['Other', 0.1];
        answers[id] = choice(category, confidence);
      } else if (kind === 'merchant') {
        answers[id] = choice('new', 0.9);
      } else if (kind === 'kind') {
        const row = rows[Number(suffix)];
        answers[id] = /SELF TRANSFER/.test(row?.description ?? '')
          ? choice('transfer', 0.95)
          : choice(row?.kindLabel === 'likely income' ? 'income' : 'expense', 0.99);
      }
    }
    return Promise.resolve(
      Response.json({
        model: 'jev-1.13',
        answers,
        usage: { input_tokens: 100, output_tokens: 20, cost: 0.002 },
      }),
    );
  };

  const logger = createLogger('silent');
  const layer = createDecisionLayer({
    config: CONFIGURED,
    logger,
    client: createJevClient({
      apiKey: 'test-key',
      model: 'jev-latest',
      timeoutMs: 1000,
      fetch,
      sleep: () => Promise.resolve(),
    }),
    cache: memoryCache(),
    telemetry: memoryTelemetry(),
    breaker: createBreaker({ monthlyBudgetUsd: options.monthlyBudgetUsd ?? 100 }),
  });
  return { layer, requests };
}
