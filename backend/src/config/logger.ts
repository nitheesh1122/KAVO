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
