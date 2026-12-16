/**
 * A row's own merchant key, used when D3 does not attach it to an existing one
 * (plan §2: "else create key from description"). Mechanical normalisation only —
 * lower-case words with no digits, first four kept — so the same description
 * always yields the same key. Matching *different* descriptions to one merchant
 * is D3's judgment, never this function's.
 */
export function ownMerchantKey(description: string): string {
  const words = description
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !/\d/.test(w));
  const key = words.slice(0, 4).join('-').slice(0, 48);
  return key || 'unknown';
}
