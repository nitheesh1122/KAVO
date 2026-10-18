import { z } from 'zod';

import { ERROR_CODES } from '../constants/errorCodes.js';

/** Error envelope: `{ error: { code, message, details? } }` (§6). */
export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

/** Success envelope: `{ data, meta? }` (§6). */
export const successEnvelopeSchema = <T extends z.ZodType>(data: T) =>
  z.object({
    data,
    meta: z.record(z.string(), z.unknown()).optional(),
  });
