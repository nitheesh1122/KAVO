import { expectAccessible } from './axe';
import { expect, test } from './fixtures';

/** Automated accessibility checks on every public and Phase A screen. */
const PUBLIC_PAGES: [string, string | RegExp][] = [
  ['/', /Understand your money/],
  ['/login', 'Sign in'],
  ['/register', 'Create your account'],
  ['/forgot-password', 'Forgot your password?'],
  ['/reset-password#token=example', 'Choose a new password'],
  ['/no-such-page', 'Page not found'],
];

for (const viewport of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 390, height: 844 },
]) {
  test.describe(`accessibility (${viewport.name})`, () => {
    // Reduced motion: axe must measure final colours, not text mid fade-in.
    test.use({
      viewport: { width: viewport.width, height: viewport.height },
      contextOptions: { reducedMotion: 'reduce' },
    });

    for (const [path, heading] of PUBLIC_PAGES) {
      test(path, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectAccessible(page);
      });
    }

    test('form errors and the onboarding welcome', async ({ page }) => {
      await page.goto('/login');
      await page.getByRole('button', { name: 'Sign in' }).click();
      await expect(page.getByText('Enter your password')).toBeVisible();
      await expectAccessible(page);

      await page.goto('/register');
      await page
        .getByLabel('Email', { exact: true })
        .fill(`a11y-${viewport.name}-${Date.now()}@example.com`);
      await page.getByLabel('Password', { exact: true }).fill('blue-river-42');
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByRole('heading', { name: 'Welcome to Kavo' })).toBeVisible();
      await expectAccessible(page);
    });
  });
}
