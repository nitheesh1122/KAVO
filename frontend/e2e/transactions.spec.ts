import { expectAccessible } from './axe';
import { expect, test } from './fixtures';
import { onboardWithSample } from './flows';

/**
 * Phase C transactions journey against the real API. E2E has no TypeSafe key,
 * so every imported row starts as "Not sorted yet" + "Needs review".
 */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('review, correct, edit and delete transactions', async ({ page }) => {
  await onboardWithSample(page, 'txn');
  await page.getByRole('link', { name: 'Transactions' }).first().click();
  await expect(page.getByRole('heading', { name: 'Transactions', level: 1 })).toBeVisible();

  const list = page.getByRole('list', { name: 'Transactions' });
  await expect(list.getByRole('listitem')).toHaveCount(25);
  const reviewChip = page.getByRole('button', { name: 'Needs review (25)' });
  await expect(reviewChip).toBeVisible();
  await expectAccessible(page);

  // Filter by text; the filter lives in the URL and survives a reload.
  await page.getByLabel('Search descriptions').fill('salary');
  await page.getByLabel('Search descriptions').press('Enter');
  await expect(page).toHaveURL(/q=salary/);
  await page.reload();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  const salary = list.getByRole('listitem').first();
  await expect(salary).toContainText('SALARY');

  // A user category wins and resolves the review.
  await salary.getByLabel(/Category for/).selectOption('Income');
  await expect(salary).toContainText('Set by you');
  await expect(salary).not.toContainText('Needs review');
  await expect(page.getByRole('button', { name: 'Needs review (24)' })).toBeVisible();
  await page.getByRole('button', { name: 'Apply to similar' }).click();
  await expect(page.getByText(/nothing else was changed|needed changing/)).toBeVisible();

  // Amount edit as signed paise.
  await salary.getByRole('button', { name: 'Edit amount' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit amount' });
  await dialog.getByLabel('Amount (₹)').fill('86,000');
  await dialog.getByRole('button', { name: 'Save amount' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(salary).toContainText('₹86,000.00');

  // Delete with confirmation.
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(25);
  const first = list.getByRole('listitem').first();
  const description = (await first.locator('p').nth(1).innerText()).trim();
  await first.getByRole('button', { name: 'Delete' }).click();
  await page
    .getByRole('dialog', { name: 'Delete this transaction?' })
    .getByRole('button', { name: 'Delete' })
    .click();
  await expect(list.getByRole('listitem')).toHaveCount(24);
  await expect(list).not.toContainText(description);

  // Review filter and mobile layout.
  await page.getByRole('button', { name: /Needs review/ }).click();
  await expect(page).toHaveURL(/review=pending/);
  await expect(list.getByRole('listitem').first()).toContainText('Needs review');
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('navigation', { name: 'Main (mobile)' })).toBeVisible();
  await expectAccessible(page);
});
