/**
 * Phase D eval fixtures (§12): 30 synthetic budgets (D5) and 20 reminder
 * scenarios (D6). Always checked: the fixtures leave the server privacy-safe in
 * ONE call each. With a real TYPESAFE_API_KEY (nightly/live runs, Phase E CI)
 * the same fixtures measure Jev's answers: label accuracy, monotonicity
 * ("more spending never improves the label") and the already-paid drill.
 */
import { readFileSync } from 'node:fs';

import { SEVERITY_LABELS } from '@kavo/shared';
import { describe, expect, it } from 'vitest';

import { createLogger } from '../../src/config/logger.js';
import { loadJevConfig } from '../../src/services/jev/config.js';
import {
  type BudgetInput,
  createDecisionLayer,
  type ReminderInput,
} from '../../src/services/jev/decisionLayer.js';
import { findPrivacyViolations } from '../../src/services/jev/privacy.js';
import { buildLayer, memoryCache, memoryTelemetry } from '../helpers/jev.js';

interface D5Fixture {
  id: string;
  group: string;
  input: BudgetInput;
  expected: { label: (typeof SEVERITY_LABELS)[number]; willExceed: boolean };
}
interface D6Fixture {
  id: string;
  input: ReminderInput;
  expected: { surfaced: boolean };
}

const load = <T>(name: string) =>
  JSON.parse(readFileSync(new URL(`fixtures/${name}`, import.meta.url), 'utf8')) as T;
const d5 = load<D5Fixture[]>('d5-budgets.json');
const d6 = load<D6Fixture[]>('d6-reminders.json');

describe('Phase D eval fixtures', () => {
  it('cover 30 budgets and 20 reminder scenarios, including the already-paid drill', () => {
    expect(d5).toHaveLength(30);
    expect(d6).toHaveLength(20);
    expect(d6.find((f) => f.id === 'due3-paid')?.expected.surfaced).toBe(false);
    expect(d6.find((f) => f.id === 'due3-unpaid')?.expected.surfaced).toBe(true);
    for (const f of d5) expect(SEVERITY_LABELS).toContain(f.expected.label);
  });

  it('send every budget in ONE privacy-safe call', async () => {
    const { layer, transport } = buildLayer();
    await layer.scoreBudgets(d5.map((f) => f.input));
    expect(transport.requests).toHaveLength(1);
    const state = transport.requests[0]?.body.state;
    expect(findPrivacyViolations(state)).toEqual([]);
    // Percentages leave rounded to the nearest 5 — coarse ratios, not figures.
    const percents = JSON.stringify(state).match(/\d+%/g) ?? [];
    expect(percents.length).toBeGreaterThan(0);
    for (const p of percents) expect(Number.parseInt(p, 10) % 5).toBe(0);
  });

  it('send every reminder in ONE privacy-safe call', async () => {
    const { layer, transport } = buildLayer();
    await layer.surfaceReminders(d6.map((f) => f.input));
    expect(transport.requests).toHaveLength(1);
    expect(findPrivacyViolations(transport.requests[0]?.body.state)).toEqual([]);
  });
});

const live = loadJevConfig();

describe.skipIf(!live.configured)('Phase D evals against live Jev', () => {
  // In-memory cache and telemetry: eval runs need no database.
  const layer = createDecisionLayer({
    config: live,
    logger: createLogger('silent'),
    cache: memoryCache(),
    telemetry: memoryTelemetry(),
  });

  it('D5: labels match the fixtures and more spending never improves the label', async () => {
    const { decisions } = await layer.scoreBudgets(d5.map((f) => f.input));
    const rank = (label: string | undefined) =>
      label === undefined ? -1 : SEVERITY_LABELS.indexOf(label as (typeof SEVERITY_LABELS)[number]);
    const correct = d5.filter((f, i) => decisions[i]?.label === f.expected.label).length;
    expect(correct / d5.length).toBeGreaterThanOrEqual(0.8);

    for (const group of new Set(d5.map((f) => f.group))) {
      const ranks = d5
        .map((f, i) => ({ f, r: rank(decisions[i]?.label) }))
        .filter(({ f, r }) => f.group === group && r >= 0)
        .sort((a, b) => a.f.input.usedPct - b.f.input.usedPct)
        .map(({ r }) => r);
      expect(ranks, group).toEqual([...ranks].sort((a, b) => a - b));
    }
  });

  it('D6: surfaces unpaid bills due soon and never the already-paid ones', async () => {
    const { decisions } = await layer.surfaceReminders(d6.map((f) => f.input));
    const correct = d6.filter((f, i) => decisions[i]?.surfaced === f.expected.surfaced).length;
    expect(correct / d6.length).toBeGreaterThanOrEqual(0.85);
    const paidSoon = d6.findIndex((f) => f.id === 'due3-paid');
    expect(decisions[paidSoon]?.surfaced).toBe(false);
  });
});
