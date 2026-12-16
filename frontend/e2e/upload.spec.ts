import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { expectAccessible } from './axe';
import { expect, test } from './fixtures';

/**
 * Phase B upload journey against the real API (no TypeSafe key in E2E, so the
 * column-matching step and the review path are always exercised).
 */
const SAMPLE = fileURLToPath(new URL('../../docs/samples/b-2026-12.csv', import.meta.url));
const MALFORMED = fileURLToPath(
  new URL('../../docs/samples/f-malformed-rows.csv', import.meta.url),
);

const uniqueEmail = () =>
  `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

async function register(page: Page) {
  await page.goto('/register');
  await page.getByLabel('Email', { exact: true }).fill(uniqueEmail());
  await page.getByLabel('Password', { exact: true }).fill('blue-river-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kavo' })).toBeVisible();
}

/** Layout B: Txn Date · Value Date · Description · Ref No. · Debit · Credit · Balance. */
async function matchLayoutB(page: Page) {
  await expect(page.getByText(/match the columns yourself/)).toBeVisible();
  await page.getByLabel(/Separate money in \/ out/).check();
  await page.getByLabel('Date', { exact: true }).selectOption('Txn Date');
  await page.getByLabel('Description', { exact: true }).selectOption('Description');
  await page.getByLabel('Money out (debit)').selectOption('Debit');
  await page.getByLabel('Money in (credit)').selectOption('Credit');
  await page.getByLabel('Balance (optional)').selectOption('Balance');
}

test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('first upload: privacy notice → match columns → confirm → dashboard', async ({ page }) => {
  await register(page);
  await page.getByRole('link', { name: 'Let’s start' }).click();
  await expect(page.getByRole('heading', { name: 'Upload your first statement' })).toBeVisible();

  await page.getByLabel('Bank statement CSV file').setInputFiles(SAMPLE);
  const notice = page.getByRole('dialog', { name: 'Before you upload' });
  await expect(notice).toBeVisible();
  await expect(notice.getByText('What is never sent')).toBeVisible();
  await expectAccessible(page);
  await notice.getByRole('button', { name: 'I understand, continue' }).click();

  await matchLayoutB(page);
  await expect(page).toHaveURL(/\/onboarding\/upload\?batch=/);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Continue import' }).click();

  await expect(page.getByText('Import finished')).toBeVisible();
  await expect(page.getByText('transactions added')).toBeVisible();
  await expect(page.getByText('Sorting is paused for now')).toBeVisible();
  await page.getByRole('link', { name: 'See what we found' }).click();

  await expect(page.getByRole('heading', { name: 'Here’s what we found' })).toBeVisible();
  const rows = page.getByRole('list', { name: 'Imported transactions' }).getByRole('listitem');
  await expect(rows).toHaveCount(8);
  await expect(rows.first()).toContainText('Not sorted yet');
  await expect(rows.first()).toContainText('Needs review');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Looks good — go to my dashboard' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page).toHaveURL(/\/app\/dashboard$/);

  // Onboarding is over: its pages now send the user to the app.
  await page.goto('/onboarding/upload');
  await expect(page).toHaveURL(/\/app\/dashboard$/);
});

test('uploads page: duplicates skipped, unreadable rows reported, history kept', async ({
  page,
}) => {
  await register(page);
  await page.goto('/onboarding/upload');
  await page.getByLabel('Bank statement CSV file').setInputFiles(SAMPLE);
  await page.getByRole('button', { name: 'I understand, continue' }).click();
  await matchLayoutB(page);
  await page.getByRole('button', { name: 'Continue import' }).click();
  await page.getByRole('link', { name: 'See what we found' }).click();
  await page.getByRole('button', { name: 'Looks good — go to my dashboard' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  await page.getByRole('link', { name: 'Upload a statement' }).click();
  await expect(page.getByRole('heading', { name: 'Uploads', level: 1 })).toBeVisible();

  // The same statement again: nothing new, every row recognised as a duplicate.
  await page.getByLabel('Bank statement CSV file').setInputFiles(SAMPLE);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await matchLayoutB(page);
  await page.getByRole('button', { name: 'Continue import' }).click();
  await expect(page.getByText('Import finished')).toBeVisible();
  await expect(page.getByText('already imported, skipped').locator('xpath=..')).toContainText('25');

  // Malformed rows are listed with reasons, not dropped silently.
  await page.getByRole('button', { name: 'Upload another file' }).click();
  await page.getByLabel('Bank statement CSV file').setInputFiles(MALFORMED);
  await matchLayoutB(page);
  await page.getByRole('button', { name: 'Continue import' }).click();
  await expect(page.getByText('Import finished')).toBeVisible();
  await page.getByText('See the 5 rows we couldn’t read').click();
  await expect(page.getByText(/Line 20: date could not be read/)).toBeVisible();
  await expectAccessible(page);

  const history = page.getByRole('list').filter({ hasText: 'f-malformed-rows.csv' });
  await expect(history.getByRole('button')).toHaveCount(3);
  await expect(history.getByRole('button', { name: /f-malformed-rows\.csv/ })).toContainText(
    'Imported',
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Main (mobile)' })).toBeVisible();
  await expectAccessible(page);
});
