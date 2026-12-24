import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Dev and preview proxy /api to the local API so the SPA and API share an origin:
// the refresh cookie and the readable CSRF cookie then work exactly as in production,
// where both sit under COOKIE_DOMAIN.
const apiProxy = {
  '/api': { target: process.env.KAVO_API_PROXY ?? 'http://localhost:4000', changeOrigin: false },
};

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: apiProxy },
  preview: { port: 4173, strictPort: true, proxy: apiProxy },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/setup.ts'],
    // TEST-2: `npm run test:coverage`. Needs @vitest/coverage-v8 (not installed
    // yet — a dependency change that needs approval).
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/main.tsx', 'src/pages/dev/**'],
      reporter: ['text-summary', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
