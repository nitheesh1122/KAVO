import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';

import { E2E_API_PORT } from '../playwright.config';

const PASSWORD = 'blue-river-42';
const NEW_PASSWORD = 'green-hill-77';

const uniqueEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Kavo' })).toBeVisible();
}

/**
 * Signs out and waits for the redirect, which happens only after the server has
 * revoked the session. Navigating away earlier can abort the logout request,
 * leaving a live refresh cookie that silently signs the user back in.
 */
async function signOut(page: Page) {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
}

async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

test('register → onboarding → reload keeps the session → sign out → sign in', async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await expect(page.getByText(`Signed in as ${email}`)).toBeVisible();

  // The access token is memory-only; a reload restores the session via the refresh cookie.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome to Kavo' })).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  expect(stored).toBe('{}');

  await signOut(page);

  // Signed out: the app is closed and a reload does not bring the session back.
  await page.goto('/app/dashboard');
  await expect(page).toHaveURL(/\/login$/);

  await signIn(page, email);
  await expect(page).toHaveURL(/\/onboarding\/welcome$/);
});

test('wrong password shows the generic error', async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await signOut(page);

  await signIn(page, email, 'not-the-password-1');
  await expect(page.getByRole('alert')).toHaveText(/Email or password is incorrect/);
});

test('duplicate registration is refused', async ({ page }) => {
  const email = uniqueEmail();
  await register(page, email);
  await signOut(page);

  await page.goto('/register');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('alert')).toHaveText(/already exists/);
});

test('password reset via emailed link', async ({ page, request }) => {
  const email = uniqueEmail();
  await register(page, email);
  await signOut(page);

  await page.getByRole('link', { name: 'Forgot your password?' }).click();
  // The sign-in page also has an "Email" field: wait for the new page before typing,
  // or a slow runner fills the old field and submits an empty form.
  await expect(page.getByRole('heading', { name: 'Forgot your password?' })).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill(email);
  const sent = page.waitForResponse((res) => res.url().endsWith('/auth/forgot-password'));
  await page.getByRole('button', { name: 'Send reset link' }).click();
  const response = await sent;
  expect(response.status(), await response.text()).toBe(202);
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await expect(page.getByText(/If an account exists/)).toBeVisible();

  const outbox = await request.get(
    `http://localhost:${E2E_API_PORT}/__e2e/outbox?to=${encodeURIComponent(email)}`,
  );
  const [message] = ((await outbox.json()) as { data: { text: string }[] }).data;
  const link = /https?:\/\/\S+\/reset-password#token=[\w-]+/.exec(message?.text ?? '')?.[0];
  expect(link).toBeTruthy();

  await page.goto(link ?? '');
  await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByText(/Password updated/)).toBeVisible();

  await signIn(page, email, PASSWORD);
  await expect(page.getByRole('alert')).toHaveText(/Email or password is incorrect/);
  await signIn(page, email, NEW_PASSWORD);
  await expect(page).toHaveURL(/\/onboarding\/welcome$/);

  // The link is single-use.
  await signOut(page);
  await page.goto(link ?? '');
  await page.getByLabel('New password', { exact: true }).fill('third-pass-99');
  await page.getByLabel('Confirm new password', { exact: true }).fill('third-pass-99');
  await page.getByRole('button', { name: 'Update password' }).click();
  await expect(page.getByRole('alert')).toHaveText(/invalid or has expired/);
});
