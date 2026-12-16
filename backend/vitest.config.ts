import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // bcrypt runs at the production cost (12) in tests, so auth flows need headroom.
    testTimeout: 20_000,
  },
});
