import { expectAccessible } from './axe';
import { expect, test } from './fixtures';
import { onboardWithSample } from './flows';

/** Phase E settings journey against the real API: hide amounts, password, delete. */
test.use({ contextOptions: { reducedMotion: 'reduce' } });

test('settings: hide amounts, change password, delete the account', async ({ page }) => {
  const email = await onboardWithSample(page, 'settings');
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(2); // sidebar + account panel
  await expectAccessible(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectAccessible(page);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Hide amounts masks figures across the app.
  await page.getByRole('switch', { name: /Hide amounts/ }).check();
  await page.getByRole('link', { name: 'Dashboard' }).first().click();
  await expect(page.getByText('Amount hidden').first()).toBeAttached();
  await page.getByRole('link', { name: 'Settings' }).first().click();
  await page.getByRole('switch', { name: /Hide amounts/ }).uncheck();

  // Change the password; the new one works after signing out.
  await page.getByLabel('Current password', { exact: true }).fill('blue-river-42');
  await page.getByLabel('New password', { exact: true }).fill('green-hill-77');
  await page.getByLabel('Confirm new password', { exact: true }).fill('green-hill-77');
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page.getByText('Password changed')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).first().click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('green-hill-77');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();

  // Delete the account: typed confirmation and the password, then it can no longer sign in.
  await page.goto('/app/settings');
  await page.getByRole('button', { name: 'Delete my account' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
  await dialog.getByLabel('Type DELETE to confirm').fill('DELETE');
  await dialog.getByLabel('Your password', { exact: true }).fill('green-hill-77');
  await dialog.getByRole('button', { name: 'Delete everything' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('green-hill-77');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('alert')).toHaveText(/Email or password is incorrect/);
});
