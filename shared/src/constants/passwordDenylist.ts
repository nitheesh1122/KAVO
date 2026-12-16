/**
 * Small common-password denylist (§9.3 password policy). Deterministic security
 * policy (Tier A) — compared case-insensitively. Only entries that would otherwise
 * pass the letter + digit + length rules are worth listing.
 */
export const PASSWORD_DENYLIST: readonly string[] = [
  'password1',
  'password12',
  'password123',
  'passw0rd',
  'p@ssw0rd',
  'abc12345',
  'abcd1234',
  'qwerty123',
  'qwerty12',
  'qwerty1234',
  '1q2w3e4r',
  '1qaz2wsx',
  'iloveyou1',
  'admin123',
  'admin1234',
  'welcome1',
  'welcome123',
  'letmein1',
  'test1234',
  'pass1234',
  'india123',
  'india@123',
  'monkey123',
  'dragon123',
  'football1',
  'sunshine1',
  'princess1',
  'master123',
  'changeme1',
  'kavo1234',
];
