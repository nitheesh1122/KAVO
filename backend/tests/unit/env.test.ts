import { describe, expect, it } from 'vitest';

import { loadEnv } from '../../src/config/env.js';

describe('loadEnv', () => {
  it('applies defaults when variables are absent', () => {
    expect(loadEnv({})).toEqual({ NODE_ENV: 'development', PORT: 4000 });
  });

  it('coerces PORT from a string', () => {
    expect(loadEnv({ NODE_ENV: 'test', PORT: '5050' }).PORT).toBe(5050);
  });

  it('fails fast on invalid values', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/Invalid environment configuration/);
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(/Invalid environment configuration/);
  });
});
