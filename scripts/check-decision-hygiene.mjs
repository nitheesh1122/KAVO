#!/usr/bin/env node
/**
 * Decision-hygiene gate (KAVO_SYSTEMS_DESIGN.md §12, KAVO_JEV_DECISION_PLAN.md §9).
 *
 * Fails the build when application source contains the shapes of hardcoded
 * judgment: rule-based categorizer files, keyword→category merchant tables, or
 * 80/100 severity-style threshold comparisons. It is a heuristic backstop for
 * code review, not a proof — AGENTS.md remains the rule.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SCANNED_DIRS = ['backend/src', 'shared/src', 'frontend/src'];
const SOURCE_EXT = /\.(?:[cm]?[jt]sx?)$/;

const FORBIDDEN_FILE_NAMES = [
  { pattern: /categori[sz]er/i, reason: 'rule-based categorizer file' },
  { pattern: /keyword.?(?:map|table|rules?)/i, reason: 'keyword rule table file' },
];

const FORBIDDEN_CONTENT = [
  {
    // A merchant name appearing in application source signals a keyword→category map.
    pattern:
      /\b(?:swiggy|zomato|uber|ola|flipkart|amazon|paytm|phonepe|gpay|netflix|bigbasket|blinkit|zepto|irctc|myntra)\b/i,
    reason: 'merchant keyword in source (keyword→category maps are forbidden)',
  },
  {
    pattern: /(?:[<>]=?|===?)\s*(?:80|100)(?![\d.])|(?<![\d.])(?:80|100)\s*(?:[<>]=?|===?)/,
    reason: 'hardcoded 80/100 threshold comparison (severity belongs to Jev D5)',
  },
];

/** @returns {{file: string, line: number, reason: string}[]} */
export function scanSource(relPath, text) {
  const findings = [];
  const base = relPath.split(/[\\/]/).pop() ?? relPath;
  for (const { pattern, reason } of FORBIDDEN_FILE_NAMES) {
    if (pattern.test(base)) findings.push({ file: relPath, line: 0, reason });
  }
  text.split(/\r?\n/).forEach((lineText, i) => {
    for (const { pattern, reason } of FORBIDDEN_CONTENT) {
      if (pattern.test(lineText)) findings.push({ file: relPath, line: i + 1, reason });
    }
  });
  return findings;
}

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (SOURCE_EXT.test(name)) yield full;
  }
}

export function scanRepo(root) {
  const findings = [];
  for (const dir of SCANNED_DIRS) {
    for (const file of walk(join(root, dir))) {
      const rel = relative(root, file).split(sep).join('/');
      findings.push(...scanSource(rel, readFileSync(file, 'utf8')));
    }
  }
  return findings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const findings = scanRepo(root);
  if (findings.length > 0) {
    console.error('Decision-hygiene gate FAILED:');
    for (const f of findings) console.error(`  ${f.file}:${f.line}  ${f.reason}`);
    console.error('\nJudgments about meaning belong in backend/src/services/jev/ (see AGENTS.md).');
    process.exit(1);
  }
  console.log(`Decision-hygiene gate passed (${SCANNED_DIRS.join(', ')}).`);
}
