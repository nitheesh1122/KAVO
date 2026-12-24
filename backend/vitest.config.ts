import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Downloads the MongoDB test binary once, before parallel files race for it.
    globalSetup: ['tests/globalSetup.ts'],
    // Each file starts its own in-memory MongoDB and signs users up with bcrypt at
    // the production cost (12): too many files at once starve each other, so the
    // file-level parallelism is capped and slow auth-heavy tests get headroom.
    maxWorkers: 4,
    testTimeout: 60_000,
    // TEST-2: `npm run test:coverage`. The v8 provider package
    // (@vitest/coverage-v8, same version as vitest) is not installed yet —
    // adding it is a dependency change that needs approval.
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts'],
      reporter: ['text-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
