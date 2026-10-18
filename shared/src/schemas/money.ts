import { z } from 'zod';

/**
 * Money is a signed integer number of paise (§5): credit > 0, debit < 0.
 * Floating-point monetary values are rejected outright.
 */
export const amountMinorSchema = z.int();
