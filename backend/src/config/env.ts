import { z } from 'zod';

/**
 * Validated runtime configuration. Only variables the code reads today are
 * declared; each later phase adds its own (full list in KAVO_SYSTEMS_DESIGN.md §4
 * and backend/.env.example) so a missing secret fails fast at boot.
 */
const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
