import type { z } from 'zod';

import type { ERROR_CODES } from '../constants/errorCodes.js';
import type {
  forgotPasswordRequestSchema,
  loginRequestSchema,
  loginResponseSchema,
  meResponseSchema,
  refreshResponseSchema,
  registerRequestSchema,
  registerResponseSchema,
  resetPasswordRequestSchema,
} from '../schemas/auth.js';
import type { errorEnvelopeSchema } from '../schemas/envelope.js';
import type { amountMinorSchema } from '../schemas/money.js';

export type ErrorCode = (typeof ERROR_CODES)[number];
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
export type AmountMinor = z.infer<typeof amountMinorSchema>;

export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type RegisterResponse = z.infer<typeof registerResponseSchema>;
export type LoginRequest = z.infer<typeof loginRequestSchema>;
export type LoginResponse = z.infer<typeof loginResponseSchema>;
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;
export type ForgotPasswordRequest = z.infer<typeof forgotPasswordRequestSchema>;
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;
