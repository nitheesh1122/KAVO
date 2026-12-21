import { fileURLToPath } from 'node:url';

import type { Page } from '@playwright/test';

import { expect } from './fixtures';

export const SAMPLE_B = fileURLToPath(new URL('../../docs/samples/b-2026-12.csv', import.meta.url));

const uniqueEmail = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

/** Layout B: Txn Date · Value Date · Description · Ref No. · Debit · Credit · Balance. */
export async function matchLayoutB(page: Page) {
  await expect(page.getByText(/match the columns yourself/)).toBeVisible();
  await page.getByLabel(/Separate Money in and Money out/).check();
  await page.getByLabel('Date column', { exact: true }).selectOption('Txn Date');
  await page.getByLabel('Description column', { exact: true }).selectOption('Description');
  await page.getByLabel('Money out column', { exact: true }).selectOption('Debit');
  await page.getByLabel('Money in column', { exact: true }).selectOption('Credit');
}

/** Registers, imports sample B through onboarding and lands on the dashboard. */
export async function onboardWithSample(page: Page, prefix = 'flow'): Promise<string> {
  const email = uniqueEmail(prefix);
  await page.goto('/register');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('blue-river-42');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kavo' })).toBeVisible();
  await page.goto('/onboarding/upload');
  await page.getByLabel('Bank statement CSV file').setInputFiles(SAMPLE_B);
  await page.getByRole('button', { name: 'I understand, continue' }).click();
  await matchLayoutB(page);
  await page.getByRole('button', { name: 'Continue import' }).click();
  await page.getByRole('link', { name: 'See what we found' }).click();
  await page.getByRole('button', { name: 'Looks good — go to my dashboard' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  return email;
}
