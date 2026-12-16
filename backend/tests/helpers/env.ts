import { loadEnv, type Env } from '../../src/config/env.js';

/** Test-only placeholder values — never real secrets. */
export const TEST_ENV_SOURCE = {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/kavo-test',
  JWT_ACCESS_SECRET: 'test-access-secret-0123456789abcdef0123',
  JWT_REFRESH_SECRET: 'test-refresh-secret-0123456789abcdef012',
  CSRF_SECRET: 'test-csrf-secret-0123456789abcdef0123456',
  CORS_ORIGIN: 'http://localhost:5173',
  APP_URL: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
} as const;

export function testEnv(overrides: Record<string, string> = {}): Env {
  return loadEnv({ ...TEST_ENV_SOURCE, ...overrides });
}
