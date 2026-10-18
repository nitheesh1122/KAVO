/**
 * Stable API error codes (KAVO_SYSTEMS_DESIGN.md §6). Clients branch on these;
 * never rename or reuse a code.
 */
export const ERROR_CODES = [
  'AUTH_REQUIRED',
  'INVALID_CREDENTIALS',
  'EMAIL_TAKEN',
  'TOKEN_INVALID',
  'CSRF_FAILED',
  'RATE_LIMITED',
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'UPLOAD_INVALID_TYPE',
  'UPLOAD_TOO_LARGE',
  'UPLOAD_PARSE_FAILED',
  'MAPPING_REQUIRED',
  'BUDGET_EXISTS',
  'CATEGORY_UNKNOWN',
  'JEV_DEGRADED',
  'INTERNAL',
] as const;
