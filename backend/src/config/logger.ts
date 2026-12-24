import { pino, type Logger } from 'pino';

/**
 * Fields that must never reach a log line (§10.3), at the top level and one
 * level down (`req.headers.cookie`, `err.email`, …).
 */
export const REDACTED_KEYS = [
  'email',
  'description',
  'amountMinor',
  'token',
  'accessToken',
  'refreshToken',
  'password',
  'passwordHash',
  'cookie',
  'authorization',
] as const;

export const REDACT_PATHS = [
  ...REDACTED_KEYS,
  ...REDACTED_KEYS.map((key) => `*.${key}`),
  ...REDACTED_KEYS.map((key) => `*.*.${key}`),
  'req.headers["set-cookie"]',
  'res.headers["set-cookie"]',
  'req.headers["x-csrf-token"]',
];

export function createLogger(level: string, destination?: pino.DestinationStream): Logger {
  const options = { level, redact: { paths: REDACT_PATHS, censor: '[REDACTED]' } };
  return destination ? pino(options, destination) : pino(options);
}

export type { Logger };

/** Quoted values, email addresses and long digit runs inside an error message. */
const MESSAGE_VALUES = [/"[^"]*"/g, /'[^']*'/g, /[^\s@]+@[^\s@]+/g, /\d{4,}/g] as const;

/**
 * What an unexpected error may contribute to a log line (LOG-1): its class
 * name, a driver error code, and its message with embedded values removed.
 * Mongoose cast/validation messages and driver errors quote the offending value
 * (`Cast to ObjectId failed for value "…"`, `dup key: { … }`), which could carry
 * user data into logs.
 */
export function safeError(err: unknown): { name: string; code?: number | string; message: string } {
  if (!(err instanceof Error)) return { name: 'NonError', message: 'non-error thrown' };
  let message = err.message.slice(0, 300);
  for (const pattern of MESSAGE_VALUES) message = message.replace(pattern, '[…]');
  const code = (err as { code?: unknown }).code;
  return {
    name: err.name,
    ...(typeof code === 'number' || typeof code === 'string' ? { code } : {}),
    message,
  };
}
