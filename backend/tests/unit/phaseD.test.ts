import { REMINDER_PRIORITIES, SEVERITY_LABELS } from '@kavo/shared';
import { describe, expect, it } from 'vitest';

import { addMonths, daysBetween, dayInMonth } from '../../src/services/calendar.js';
import {
  applyDuplicate,
  applyReminder,
  applySeverity,
  scoreLevel,
} from '../../src/services/jev/policy.js';
import { PRIORITY_CRITERIA, SEVERITY_CRITERIA } from '../../src/services/jev/questions.js';
import type { JevAnswer } from '../../src/services/jev/types.js';

const scoreAnswer = (
  score: number,
  confidence: number,
  probabilities: Record<string, number> = {},
): JevAnswer => ({ type: 'score', score, confidence, probabilities });

describe('scoreLevel', () => {
  it('prefers probabilities keyed by criterion', () => {
    const answer = scoreAnswer(0, 0.9, {
      [SEVERITY_CRITERIA[1]]: 0.2,
      [SEVERITY_CRITERIA[2]]: 0.7,
    });
    expect(scoreLevel(answer, SEVERITY_CRITERIA)).toBe(2);
  });

  it('falls back to a 0-based index and rejects anything out of range', () => {
    expect(scoreLevel(scoreAnswer(3, 0.9), SEVERITY_CRITERIA)).toBe(3);
    expect(scoreLevel(scoreAnswer(4, 0.9), SEVERITY_CRITERIA)).toBeNull();
    expect(scoreLevel(scoreAnswer(-1, 0.9), SEVERITY_CRITERIA)).toBeNull();
    expect(scoreLevel({ type: 'refusal' }, SEVERITY_CRITERIA)).toBeNull();
    expect(scoreLevel(undefined, SEVERITY_CRITERIA)).toBeNull();
  });
});

describe('applySeverity (D5)', () => {
  const willExceed: JevAnswer = { type: 'noul', noul: 0.8 };

  it('acts only at or above the D5 cutoff', () => {
    expect(
      applySeverity(scoreAnswer(3, 0.9), willExceed, SEVERITY_LABELS, SEVERITY_CRITERIA),
    ).toEqual({ label: 'over', willExceed: true, confidence: 0.9 });
    expect(
      applySeverity(scoreAnswer(3, 0.6), willExceed, SEVERITY_LABELS, SEVERITY_CRITERIA)?.label,
    ).toBe('over');
    expect(
      applySeverity(scoreAnswer(3, 0.59), willExceed, SEVERITY_LABELS, SEVERITY_CRITERIA),
    ).toBeNull();
  });

  it('never invents a label from a missing or malformed answer', () => {
    expect(applySeverity(undefined, willExceed, SEVERITY_LABELS, SEVERITY_CRITERIA)).toBeNull();
    expect(
      applySeverity({ type: 'refusal' }, willExceed, SEVERITY_LABELS, SEVERITY_CRITERIA),
    ).toBeNull();
    expect(
      applySeverity(scoreAnswer(0, 0.9), { type: 'refusal' }, SEVERITY_LABELS, SEVERITY_CRITERIA),
    ).toEqual({ label: 'on_track', willExceed: false, confidence: 0.9 });
  });
});

describe('applyReminder (D6)', () => {
  it('surfaces at Noul ≥0.6 and reads the priority level', () => {
    const high = scoreAnswer(2, 0.9);
    expect(
      applyReminder({ type: 'noul', noul: 0.6 }, high, REMINDER_PRIORITIES, PRIORITY_CRITERIA),
    ).toEqual({ surfaced: true, priority: 'high' });
    expect(
      applyReminder(
        { type: 'noul', noul: 0.59 },
        undefined,
        REMINDER_PRIORITIES,
        PRIORITY_CRITERIA,
      ),
    ).toEqual({ surfaced: false, priority: null });
    expect(applyReminder(undefined, high, REMINDER_PRIORITIES, PRIORITY_CRITERIA)).toBeNull();
  });
});

describe('calendar helpers', () => {
  const d = (s: string) => new Date(`${s}T00:00:00.000Z`);

  it('moves due dates by months, clamping to short months but keeping the anchor day', () => {
    expect(addMonths(d('2026-01-31'), 1)).toEqual(d('2026-02-28'));
    expect(addMonths(d('2026-02-28'), 1, 31)).toEqual(d('2026-03-31'));
    expect(addMonths(d('2026-12-15'), 1)).toEqual(d('2027-01-15'));
    expect(addMonths(d('2026-03-31'), -1)).toEqual(d('2026-02-28'));
    expect(dayInMonth(2028, 2, 30)).toEqual(d('2028-02-29'));
  });

  it('counts whole days between UTC dates', () => {
    expect(daysBetween(d('2026-12-01'), d('2026-12-04'))).toBe(3);
    expect(daysBetween(d('2026-12-04'), d('2026-12-01'))).toBe(-3);
  });
});

describe('applyDuplicate (D7)', () => {
  const choiceAnswer = (choice: string, confidence: number): JevAnswer => ({
    type: 'choice',
    choice,
    confidence,
    probabilities: { [choice]: confidence },
  });

  it('flags only a named candidate at ≥0.8', () => {
    expect(applyDuplicate(choiceAnswer('c1', 0.9), 2)).toBe(1);
    expect(applyDuplicate(choiceAnswer('c1', 0.79), 2)).toBeNull();
    expect(applyDuplicate(choiceAnswer('none', 0.99), 2)).toBeNull();
    expect(applyDuplicate(choiceAnswer('c5', 0.99), 2)).toBeNull();
    expect(applyDuplicate(undefined, 2)).toBeNull();
  });
});
