import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // Each file starts its own in-memory MongoDB and signs users up with bcrypt at
    // the production cost (12): too many files at once starve each other, so the
    // file-level parallelism is capped and slow auth-heavy tests get headroom.
    maxWorkers: 4,
    testTimeout: 60_000,
  },
});
