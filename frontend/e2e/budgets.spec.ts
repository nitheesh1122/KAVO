import { expectAccessible } from './axe';
import { expect, test } from './fixtures';
import { onboardWithSample } from './flows';

/**
 * Phase D journey against the real API. E2E has no TypeSafe key, so ratings and
 * due-soon judgments are unavailable: the UI must say so and never guess.
 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('budgets: add, see spending, edit, pause and resume', async ({ page }) => {
  await onboardWithSample(page, 'budget');
  await page.getByRole('link', { name: 'Budgets' }).first().click();
  await expect(page.getByRole('heading', { name: 'No budgets yet' })).toBeVisible();

  // Every imported row is "Other" without Jev, so that is where the spending is.
  await page.getByLabel('Category', { exact: true }).selectOption('Other');
  await page.getByLabel('Monthly limit (₹)').fill('50,000');
  await page.getByRole('button', { name: 'Add budget' }).click();

  const card = page.getByRole('list', { name: 'Budgets' }).getByRole('listitem').first();
  await expect(card).toContainText('Other');
  await expect(card).toContainText('of ₹50,000.00');
  await expect(card).toContainText('Not rated yet');
  await expect(page.getByText('Ratings are paused for now')).toBeVisible();
  await expectAccessible(page);

  await card.getByRole('button', { name: 'Edit limit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Other budget' });
  await dialog.getByLabel('Monthly limit (₹)').fill('1,00,000');
  await dialog.getByRole('button', { name: 'Save limit' }).click();
  await expect(card).toContainText('of ₹1,00,000.00');

  await card.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('list', { name: 'Budgets' })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Main (mobile)' })).toContainText('Budgets');
  await expectAccessible(page);
});

test('reminders: flag a bill from transactions and manage it', async ({ page }) => {
  await onboardWithSample(page, 'remind');
  await page.goto('/app/reminders');
  await expect(page.getByRole('heading', { name: 'No reminders yet' })).toBeVisible();

  await page.goto('/app/transactions?q=AIRTEL');
  const row = page.getByRole('list', { name: 'Transactions' }).getByRole('listitem').first();
  await row.getByRole('button', { name: 'Remind me' }).click();
  const dialog = page.getByRole('dialog', { name: 'Remind me about this bill' });
  await expect(dialog.getByLabel('Next due date')).not.toHaveValue('');
  await dialog.getByRole('button', { name: 'Save reminder' }).click();
  await expect(row).toContainText('Monthly bill');

  await page.getByRole('link', { name: 'Reminders' }).first().click();
  const all = page.getByRole('list', { name: 'All reminders' });
  await expect(all.getByRole('listitem')).toHaveCount(1);
  await expect(all).toContainText('AIRTEL');
  await expect(all).toContainText(/Due (today|tomorrow|in \d+ days)/);
  await expect(page.getByText('We can’t pick out what’s due soon right now')).toBeVisible();
  await expectAccessible(page);

  await all.getByRole('button', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Stop reminding me' }).click();
  await expect(page.getByRole('heading', { name: 'No reminders yet' })).toBeVisible();
});
