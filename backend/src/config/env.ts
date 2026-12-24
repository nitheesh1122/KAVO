import { z } from 'zod';

const DURATION_UNITS_MS = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 } as const;

/** Parses a duration such as `15m` or `30d` into milliseconds. */
export function parseDurationMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value.trim());
  if (!match) throw new Error(`Invalid duration "${value}" (expected e.g. 15m, 30d)`);
  const [, amount, unit] = match as unknown as [string, string, keyof typeof DURATION_UNITS_MS];
  return Number(amount) * DURATION_UNITS_MS[unit];
}

const durationMs = z
  .string()
  .regex(/^\d+[smhd]$/, 'expected a duration such as 15m or 30d')
  .transform(parseDurationMs)
  .refine((ms) => ms > 0, 'must be greater than zero');

const secret = z.string().min(32, 'must be at least 32 characters');

/** SEC-3: shared counters by default in production, where several instances may run. */
export function resolveSharedState(
  nodeEnv: 'development' | 'test' | 'production',
  value: 'memory' | 'mongo' | undefined,
): 'memory' | 'mongo' {
  return value ?? (nodeEnv === 'production' ? 'mongo' : 'memory');
}

/**
 * Validated runtime configuration (§4 env vars). A missing or weak secret fails
 * fast at boot. TypeSafe/Jev variables are deliberately absent: only
 * `services/jev/config.ts` reads them (AGENTS.md rule 3).
 */
const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// URI'),

    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    ACCESS_TTL: durationMs.default(parseDurationMs('15m')),
    REFRESH_TTL: durationMs.default(parseDurationMs('30d')),
    CSRF_SECRET: secret,
    /** Parent domain shared by the SPA and API in production; omitted for localhost. */
    COOKIE_DOMAIN: z.string().trim().optional(),
    CORS_ORIGIN: z.url(),

    EMAIL_PROVIDER: z.enum(['console']).default('console'),
    EMAIL_FROM: z.email().default('no-reply@kavo.local'),
    APP_URL: z.url(),

    UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(20).default(5),

    /**
     * Where rate-limit and login-backoff counters live (SEC-3, A29): `memory`
     * for one instance, `mongo` so every instance shares them. Defaults to
     * `mongo` in production and `memory` elsewhere.
     */
    SHARED_STATE: z.enum(['memory', 'mongo']).optional(),
    /** Bearer token for `GET /metrics` (OBS-1); the endpoint is off when unset. */
    METRICS_TOKEN: secret.optional(),

    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
  })
  .superRefine((env, ctx) => {
    const secrets = [env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET, env.CSRF_SECRET];
    if (new Set(secrets).size !== secrets.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and CSRF_SECRET must all differ',
      });
    }
    // The console transport prints reset links to stdout; never acceptable in production.
    if (env.NODE_ENV === 'production' && env.EMAIL_PROVIDER === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_PROVIDER'],
        message: 'the console email transport is not allowed in production',
      });
    }
  })
  .transform((env) => ({
    ...env,
    SHARED_STATE: resolveSharedState(env.NODE_ENV, env.SHARED_STATE),
  }));

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
