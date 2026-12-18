import { expectAccessible } from './axe';
import { expect, test } from './fixtures';
import { onboardWithSample } from './flows';

/** Phase C dashboard against the real API (sample B: 25 rows in December 2026). */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('dashboard totals, range control, insights, breakdown and trend', async ({ page }) => {
  await onboardWithSample(page, 'dash');

  await expect(page.getByText('Net for this period')).toBeVisible();
  await expect(page.getByText('1 Dec 2026 – 31 Dec 2026')).toBeVisible();
  const totals = page.getByText('Net for this period').locator('xpath=..');
  await expect(totals).toContainText('Transactions25');
  await expect(page.getByRole('list', { name: 'This month at a glance' })).toContainText(
    'New spending on Other this month',
  );
  await expect(page.getByRole('list', { name: 'Spending by category' })).toContainText('Other');
  await expectAccessible(page);

  // The trend's table view lists six months ending in December.
  await page.getByText('Show as table').click();
  const rows = page.getByRole('table').getByRole('row');
  await expect(rows).toHaveCount(7);
  await expect(rows.last()).toContainText('December 2026');

  // Range choice is kept in the URL and across navigation in this session.
  await page.getByRole('button', { name: '3 months' }).click();
  await expect(page).toHaveURL(/range=3m/);
  await expect(page.getByText('1 Oct 2026 – 31 Dec 2026')).toBeVisible();
  await page.getByRole('link', { name: 'Transactions' }).first().click();
  await page.getByRole('link', { name: 'Dashboard' }).first().click();
  await expect(page.getByRole('button', { name: '3 months' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // A correction moves the dashboard: spending re-sorts into the chosen category.
  await page.goto('/app/transactions?q=BIGBASKET');
  await page
    .getByRole('list', { name: 'Transactions' })
    .getByLabel(/Category for/)
    .first()
    .selectOption('Groceries');
  await expect(page.getByText('Saved as Groceries.')).toBeVisible();
  await page.goto('/app/dashboard');
  await expect(page.getByRole('list', { name: 'Spending by category' })).toContainText('Groceries');

  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page);
});
