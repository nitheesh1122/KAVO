import { describe, expect, it } from 'vitest';

import { kavo } from '../tailwind.config';

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x) as [number, number];
  return (a + 0.05) / (b + 0.05);
}

type Token = keyof typeof kavo;

/** Every text-on-background pairing the UI uses. Add a row when a new pairing appears. */
const TEXT_PAIRS: [fg: Token, bg: Token][] = [
  ['ink', 'white'],
  ['ink', 'bg'],
  ['gray', 'white'],
  ['gray', 'bg'],
  ['navy', 'white'],
  ['navy', 'bg'],
  ['white', 'navy'],
  ['white', 'navy-soft'],
  ['white', 'emerald-ink'],
  ['white', 'emerald-deep'],
  ['white', 'coral-ink'],
  ['emerald-ink', 'white'],
  ['emerald-ink', 'emerald-tint'],
  ['coral-ink', 'white'],
  ['coral-ink', 'coral-tint'],
  ['amber-ink', 'white'],
  ['amber-ink', 'amber-tint'],
  ['blue-ink', 'white'],
  ['blue-ink', 'blue-tint'],
  ['emerald-deep', 'emerald-tint'],
];

describe('colour contrast (WCAG AA, §8.3)', () => {
  it.each(TEXT_PAIRS)('%s on %s is at least 4.5:1', (fg, bg) => {
    expect(contrast(kavo[fg], kavo[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it('documents why the brand colours are not used for text', () => {
    // The approved brand values fail AA as text on white — hence the *-ink shades.
    expect(contrast(kavo.emerald, kavo.white)).toBeLessThan(4.5);
    expect(contrast(kavo.coral, kavo.white)).toBeLessThan(4.5);
    expect(contrast(kavo.amber, kavo.white)).toBeLessThan(4.5);
    expect(contrast(kavo.blue, kavo.white)).toBeLessThan(4.5);
  });
});
