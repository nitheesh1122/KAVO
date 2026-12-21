import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
/** Test-only API (backend/tests/e2e-server.ts): real app + in-memory MongoDB. */
export const E2E_API_PORT = 4100;

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // The test API hashes passwords with bcryptjs (cost 12) on Node's single thread:
  // many workers signing up at once queue behind each other and time out locally.
  ...(process.env.CI ? {} : { workers: 4 }),
  // Sign-up and reset run bcrypt at the production cost (12) more than once per step.
  expect: { timeout: 20_000 },
  timeout: 90_000,
  // `github` turns failures into check-run annotations, readable without log access.
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npm run e2e:server -w @kavo/backend',
      cwd: '..',
      url: `http://localhost:${E2E_API_PORT}/api/v1/healthz`,
      env: {
        KAVO_E2E_API_PORT: String(E2E_API_PORT),
        KAVO_E2E_APP_URL: `http://localhost:${PORT}`,
      },
      reuseExistingServer: !process.env.CI,
      // First run downloads the MongoDB binary used by mongodb-memory-server.
      timeout: 300_000,
    },
    {
      command: 'npm run build && npm run preview',
      url: `http://localhost:${PORT}`,
      env: { KAVO_API_PROXY: `http://localhost:${E2E_API_PORT}` },
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
