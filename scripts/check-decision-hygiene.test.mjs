import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scanSource } from './check-decision-hygiene.mjs';

test('flags rule-based categorizer files by name', () => {
  assert.equal(scanSource('backend/src/services/categorizer.ts', '').length, 1);
  assert.equal(scanSource('backend/src/services/keywordMap.ts', '').length, 1);
});

test('flags merchant keyword tables', () => {
  const findings = scanSource('x.ts', "const MAP = { SWIGGY: 'Food' };");
  assert.equal(findings.length, 1);
  assert.match(findings[0].reason, /merchant keyword/);
});

test('flags 80/100 threshold comparisons', () => {
  assert.equal(scanSource('x.ts', 'if (pct >= 80) return "close";').length, 1);
  assert.equal(scanSource('x.ts', 'if (100 < pct) over();').length, 1);
});

test('allows ordinary code', () => {
  const clean = [
    'const PORT = 4000;',
    'const limit = z.int().max(100);',
    'if (confidence >= band.high) act();',
    'const ratio = 0.85;',
    'items.slice(0, 1000);',
  ].join('\n');
  assert.deepEqual(scanSource('backend/src/app.ts', clean), []);
});
