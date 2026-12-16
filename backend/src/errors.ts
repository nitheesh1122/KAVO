import type { ErrorCode } from '@kavo/shared';

/** The only error type handlers and services should throw (§4 error taxonomy). */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly httpStatus: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
