#!/usr/bin/env node
/**
 * Manual trial of the Phase B upload API against a running dev server.
 *
 *   node scripts/trial-upload.mjs [file.csv ...]
 *
 * Defaults to every file in docs/samples. Signs in (registering on first use) as
 * TRIAL_EMAIL / TRIAL_PASSWORD, uploads each file, polls until processing stops,
 * answers the column-mapping step with the mapping recorded in the sample
 * manifest, and prints what the server reports. Dev-only; never run against
 * production.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const API = process.env.KAVO_API ?? 'http://localhost:4000/api/v1';
const EMAIL = process.env.TRIAL_EMAIL ?? 'trial@kavo.local';
const PASSWORD = process.env.TRIAL_PASSWORD ?? 'Trial-Upload-2026!';
const SAMPLES = resolve(import.meta.dirname, '../docs/samples');
const manifest = JSON.parse(readFileSync(resolve(SAMPLES, 'manifest.json'), 'utf8'));

const jar = new Map();
let accessToken = '';

function storeCookies(res) {
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(';');
    const eq = pair.indexOf('=');
    jar.set(pair.slice(0, eq), decodeURIComponent(pair.slice(eq + 1)));
  }
}

async function api(method, path, body) {
  const headers = { cookie: [...jar].map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ') };
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  if (jar.has('kavo_csrf')) headers['x-csrf-token'] = jar.get('kavo_csrf');
  let payload = body;
  if (body && !(body instanceof FormData)) {
    headers['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(API + path, { method, headers, body: payload });
  storeCookies(res);
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}

async function signIn() {
  let res = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  if (res.status === 401) {
    await api('POST', '/auth/register', { email: EMAIL, password: PASSWORD });
    res = await api('POST', '/auth/login', { email: EMAIL, password: PASSWORD });
  }
  if (res.status !== 200) throw new Error(`sign-in failed: ${JSON.stringify(res)}`);
  accessToken = res.data.accessToken;
  // Uploads require the current privacy notice to be accepted (DECISIONS.md A15).
  const { data: notice } = await api('GET', '/me/privacy');
  await api('PATCH', '/me/prefs', { privacyNoticeVersion: notice.version });
  console.log(`Signed in as ${EMAIL}\n`);
}

async function waitForBatch(id) {
  for (;;) {
    const { data } = await api('GET', `/uploads/${id}`);
    if (data.status !== 'queued' && data.status !== 'processing') return data;
    await new Promise((r) => setTimeout(r, 400));
  }
}

function report(b) {
  const c = b.counts;
  console.log(`  status:     ${b.status}${b.failureCode ? ` (${b.failureCode})` : ''}`);
  console.log(
    `  rows:       ${c.total} total · ${c.imported} imported · ${c.duplicates} duplicates · ${c.failed} unreadable`,
  );
  console.log(
    `  mapping:    ${JSON.stringify(b.columnMapping)}  date order: ${b.dateFormat ?? '-'}`,
  );
  console.log(
    `  Jev:        ${b.decisionStats.calls} calls · ${b.decisionStats.reviewCount} for review · degraded: ${b.decisionStats.degraded}`,
  );
  for (const e of b.rowErrors)
    console.log(`  row error:  line ${e.line} ${e.code}${e.column ? ` (${e.column})` : ''}`);
}

async function run(file) {
  const name = basename(file);
  console.log(`▶ ${name}`);
  const form = new FormData();
  form.append('file', new Blob([readFileSync(file)], { type: 'text/csv' }), name);
  const created = await api('POST', '/uploads', form);
  if (created.status !== 202) {
    console.log(`  rejected:   ${created.status} ${JSON.stringify(created.error)}\n`);
    return;
  }
  let batch = await waitForBatch(created.data.batchId);

  if (batch.status === 'needs_confirmation') {
    console.log(`  needs confirmation: ${batch.confirmationReasons.join(', ')}`);
    console.log(`  headers:    ${batch.headers.join(' | ')}`);
    for (const row of (batch.preview ?? []).slice(0, 2))
      console.log(`  preview:    ${row.join(' | ')}`);
    const entry = manifest.find((m) => m.file === name);
    if (!entry) {
      console.log('  (not a sample file — confirm the mapping in the UI once step 5 exists)\n');
      return;
    }
    const dateFormat = entry.dateFormat.startsWith('MM') ? 'MM/DD/YYYY' : 'DD/MM/YYYY';
    console.log(`  → confirming mapping from manifest, date order ${dateFormat}`);
    const confirmed = await api('POST', `/uploads/${batch.id}/mapping`, {
      mapping: entry.mapping,
      dateFormat,
    });
    if (confirmed.status >= 400) {
      console.log(`  confirm failed: ${JSON.stringify(confirmed.error)}\n`);
      return;
    }
    batch = await waitForBatch(batch.id);
  }
  report(batch);
  console.log();
}

const files = process.argv.slice(2).length
  ? process.argv.slice(2).map((f) => resolve(f))
  : readdirSync(SAMPLES)
      .filter((f) => f.endsWith('.csv'))
      .sort()
      .map((f) => resolve(SAMPLES, f));

await signIn();
for (const file of files) await run(file);
const { data: history } = await api('GET', '/uploads');
console.log(`Upload history for ${EMAIL}: ${history.length} batches`);
