import { test as base } from '@playwright/test';

/**
 * `test` with automatic failure diagnostics. When a test fails, its teardown
 * raises a second error carrying the page URL, the visible text, failed or
 * non-2xx network responses and browser errors. CI's `github` reporter turns
 * that error into a check-run annotation, so a failure can be diagnosed without
 * access to the job logs or the HTML report.
 */
export const test = base.extend<{ diagnostics: undefined }>({
  diagnostics: [
    async ({ page }, use, testInfo) => {
      const events: string[] = [];
      const path = (url: string) => {
        try {
          return new URL(url).pathname;
        } catch {
          return url;
        }
      };
      page.on('console', (msg) => {
        if (msg.type() === 'error') events.push(`console error: ${msg.text()}`);
      });
      page.on('pageerror', (err) => events.push(`page error: ${err.message}`));
      page.on('response', (res) => {
        if (res.status() >= 400) {
          events.push(`HTTP ${res.status()} ${res.request().method()} ${path(res.url())}`);
        }
      });
      page.on('requestfailed', (req) => {
        events.push(
          `request failed: ${req.method()} ${path(req.url())} (${req.failure()?.errorText ?? '?'})`,
        );
      });

      await use(undefined);

      if (testInfo.status !== testInfo.expectedStatus) {
        const text = await page
          .locator('body')
          .innerText({ timeout: 2000 })
          .catch(() => '(page unavailable)');
        throw new Error(
          [
            `Diagnostics for "${testInfo.title}"`,
            `URL: ${page.url()}`,
            `Events:\n${events.length ? events.join('\n') : '(none)'}`,
            `Visible text:\n${text.replace(/\n{2,}/g, '\n').slice(0, 1200)}`,
          ].join('\n'),
        );
      }
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
