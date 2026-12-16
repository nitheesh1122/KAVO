import { z } from 'zod';

/**
 * TypeSafe/Jev configuration. This is the only module that reads these
 * variables (AGENTS.md rule 3). Without `TYPESAFE_API_KEY` the layer reports
 * `unconfigured` and every decision fails into the review path (rule 9).
 */
const jevEnvSchema = z
  .object({
    TYPESAFE_API_KEY: z.string().trim().min(1).optional(),
    TYPESAFE_MODEL: z.string().trim().min(1).default('jev-latest'),
    JEV_TIMEOUT_MS: z.coerce.number().int().min(500).max(60_000).default(8000),
    JEV_MONTHLY_BUDGET_USD: z.coerce.number().positive().optional(),
    JEV_QUESTION_SET_VERSION: z.string().trim().min(1).optional(),
  })
  .superRefine((env, ctx) => {
    if (!env.TYPESAFE_API_KEY) return;
    // A configured key without a cost cap or cache version is a misconfiguration.
    if (env.JEV_MONTHLY_BUDGET_USD === undefined) {
      ctx.addIssue({ code: 'custom', path: ['JEV_MONTHLY_BUDGET_USD'], message: 'required' });
    }
    if (env.JEV_QUESTION_SET_VERSION === undefined) {
      ctx.addIssue({ code: 'custom', path: ['JEV_QUESTION_SET_VERSION'], message: 'required' });
    }
  });

export type JevConfig =
  | { configured: false; model: string; timeoutMs: number }
  | {
      configured: true;
      apiKey: string;
      model: string;
      timeoutMs: number;
      monthlyBudgetUsd: number;
      questionSetVersion: string;
    };

export function loadJevConfig(source: NodeJS.ProcessEnv = process.env): JevConfig {
  const result = jevEnvSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid Jev configuration:\n${z.prettifyError(result.error)}`);
  }
  const env = result.data;
  if (!env.TYPESAFE_API_KEY || !env.JEV_MONTHLY_BUDGET_USD || !env.JEV_QUESTION_SET_VERSION) {
    return { configured: false, model: env.TYPESAFE_MODEL, timeoutMs: env.JEV_TIMEOUT_MS };
  }
  return {
    configured: true,
    apiKey: env.TYPESAFE_API_KEY,
    model: env.TYPESAFE_MODEL,
    timeoutMs: env.JEV_TIMEOUT_MS,
    monthlyBudgetUsd: env.JEV_MONTHLY_BUDGET_USD,
    questionSetVersion: env.JEV_QUESTION_SET_VERSION,
  };
}
