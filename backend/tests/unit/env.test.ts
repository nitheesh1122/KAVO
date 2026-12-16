import { describe, expect, it } from 'vitest';

import { loadEnv, parseDurationMs } from '../../src/config/env.js';
import { TEST_ENV_SOURCE } from '../helpers/env.js';

describe('loadEnv', () => {
  it('applies defaults for optional variables', () => {
    const env = loadEnv({ ...TEST_ENV_SOURCE, NODE_ENV: undefined, LOG_LEVEL: undefined });
    expect(env).toMatchObject({
      NODE_ENV: 'development',
      PORT: 4000,
      ACCESS_TTL: 15 * 60_000,
      REFRESH_TTL: 30 * 86_400_000,
      EMAIL_PROVIDER: 'console',
      LOG_LEVEL: 'info',
    });
  });

  it('coerces PORT and parses TTL durations', () => {
    const env = loadEnv({ ...TEST_ENV_SOURCE, PORT: '5050', ACCESS_TTL: '5m', REFRESH_TTL: '7d' });
    expect(env.PORT).toBe(5050);
    expect(env.ACCESS_TTL).toBe(300_000);
    expect(env.REFRESH_TTL).toBe(604_800_000);
  });

  it('fails fast on invalid or missing values', () => {
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, PORT: 'abc' })).toThrow(/Invalid environment/);
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, NODE_ENV: 'staging' })).toThrow(/Invalid/);
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, MONGODB_URI: undefined })).toThrow(/MONGODB_URI/);
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, ACCESS_TTL: '15 minutes' })).toThrow(/ACCESS_TTL/);
  });

  it('rejects short or reused secrets', () => {
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
    expect(() =>
      loadEnv({ ...TEST_ENV_SOURCE, CSRF_SECRET: TEST_ENV_SOURCE.JWT_ACCESS_SECRET }),
    ).toThrow(/must all differ/);
  });

  it('refuses the console email transport in production', () => {
    expect(() => loadEnv({ ...TEST_ENV_SOURCE, NODE_ENV: 'production' })).toThrow(
      /console email transport/,
    );
  });
});

describe('parseDurationMs', () => {
  it('parses s/m/h/d', () => {
    expect(parseDurationMs('30s')).toBe(30_000);
    expect(parseDurationMs('15m')).toBe(900_000);
    expect(parseDurationMs('2h')).toBe(7_200_000);
    expect(parseDurationMs('30d')).toBe(2_592_000_000);
  });

  it('rejects anything else', () => {
    expect(() => parseDurationMs('15')).toThrow();
    expect(() => parseDurationMs('1w')).toThrow();
  });
});
