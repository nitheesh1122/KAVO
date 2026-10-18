import type { z } from 'zod';

import type { ERROR_CODES } from '../constants/errorCodes.js';
import type { errorEnvelopeSchema } from '../schemas/envelope.js';
import type { amountMinorSchema } from '../schemas/money.js';

export type ErrorCode = (typeof ERROR_CODES)[number];
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
export type AmountMinor = z.infer<typeof amountMinorSchema>;
