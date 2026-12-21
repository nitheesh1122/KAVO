/**
 * Categorisation (D2) and column-mapping (D1) evals (§12): 100 labelled Indian
 * transaction descriptions (target ≥90% accuracy) and 10 header variants.
 * The fixtures and their privacy are always checked; accuracy is measured
 * against live Jev when TYPESAFE_API_KEY is set (nightly CI, `npm run test:eval`).
 */
import { readFileSync } from 'node:fs';

import { CATEGORIES, columnMappingSchema, MAPPING_FIELDS } from '@kavo/shared';
import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { loadJevConfig } from '../../src/services/jev/config.js';
import { createDecisionLayer } from '../../src/services/jev/decisionLayer.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildLayer, memoryCache, memoryTelemetry } from '../helpers/jev.js';

interface D2Fixture {
  description: string;
  kindLabel: 'likely income' | 'likely expense';
  expected: (typeof CATEGORIES)[number];
}
interface D1Fixture {
  id: string;
  headers: string[];
  expected: Record<string, string>;
}

const load = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')) as T;
const d2 = load<D2Fixture[]>('d2-categories.json');
const d1 = load<D1Fixture[]>('d1-headers.json');

const rowsOf = (fixtures: D2Fixture[]) =>
  fixtures.map((f) => ({
    description: f.description,
    structuralKind: f.kindLabel === 'likely income' ? ('income' as const) : ('expense' as const),
    ownMerchantKey: f.description.toLowerCase(),
  }));
const context = { existingMerchantKeys: [], examples: [], hasDebitCreditColumns: false };

describe('D2 / D1 eval fixtures', () => {
  it('cover 100 descriptions across every category, and 10 valid header layouts', () => {
    expect(d2).toHaveLength(100);
    expect(new Set(d2.map((f) => f.expected))).toEqual(new Set(CATEGORIES));
    expect(d1).toHaveLength(10);
    for (const f of d1) {
      expect(columnMappingSchema.safeParse(f.expected).success, f.id).toBe(true);
      for (const column of Object.values(f.expected)) expect(f.headers, f.id).toContain(column);
    }
  });

  it('send all 100 descriptions in ONE privacy-safe call', async () => {
    const { layer, transport } = buildLayer();
    await layer.categorizeRows(rowsOf(d2), context);
    expect(transport.requests).toHaveLength(1);
    expect(findPrivacyViolations(transport.requests[0]?.body.state)).toEqual([]);
  });
});

const live = loadJevConfig();

describe.skipIf(!live.configured)('D2 / D1 evals against live Jev', () => {
  // In-memory cache and telemetry: eval runs need no database.
  const layer = createDecisionLayer({
    config: live,
    logger: createLogger('silent'),
    cache: memoryCache(),
    telemetry: memoryTelemetry(),
  });

  it('D2: categorises at least 90% of the labelled descriptions correctly', async () => {
    const { decisions } = await layer.categorizeRows(rowsOf(d2), context);
    const misses = d2
      .map((f, i) => ({ f, got: decisions[i]?.category.category }))
      .filter(({ f, got }) => got !== f.expected);
    const accuracy = (d2.length - misses.length) / d2.length;
    if (misses.length > 0) {
      console.log(
        `D2 accuracy ${Math.round(accuracy * 100)}%; misses:\n` +
          misses.map(({ f, got }) => `  ${f.expected} ≠ ${got}: ${f.description}`).join('\n'),
      );
    }
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
  }, 120_000);

  it('D1: maps every field of at least 9 of the 10 header layouts exactly', async () => {
    let exact = 0;
    for (const f of d1) {
      const result = await layer.mapColumns({
        headers: f.headers,
        sampleRows: [],
        fingerprint: `eval-${f.id}`,
      });
      if (result.status !== 'answered') continue;
      const got = Object.fromEntries(
        MAPPING_FIELDS.filter((k) => result.suggestion[k]).map((k) => [k, result.suggestion[k]]),
      );
      if (
        JSON.stringify(got) ===
        JSON.stringify(
          Object.fromEntries(
            MAPPING_FIELDS.filter((k) => f.expected[k]).map((k) => [k, f.expected[k]]),
          ),
        )
      ) {
        exact += 1;
      }
    }
    expect(exact).toBeGreaterThanOrEqual(9);
  }, 120_000);
});
