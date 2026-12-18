import type { Config } from 'tailwindcss';

/**
 * Design tokens. Palette decided in KAVO_SYSTEMS_DESIGN.md §8.3; the `*-ink`
 * shades are the text-safe variants of the brand colours (DECISIONS.md D1):
 * the brand values fail WCAG AA as text on white, so they are used for fills,
 * icons and charts, and `*-ink` for text and for fills that carry white text.
 * `tests/contrast.test.ts` enforces AA for every text pairing listed there.
 * Colour is never the sole signal.
 */
export const kavo = {
  navy: '#1E293B',
  'navy-soft': '#334155',
  emerald: '#10B981',
  'emerald-ink': '#047857',
  'emerald-deep': '#065F46',
  'emerald-tint': '#ECFDF5',
  coral: '#EF4444',
  'coral-ink': '#B91C1C',
  'coral-tint': '#FEF2F2',
  amber: '#F59E0B',
  'amber-ink': '#B45309',
  'amber-tint': '#FFFBEB',
  blue: '#3B82F6',
  'blue-ink': '#1D4ED8',
  'blue-tint': '#EFF6FF',
  bg: '#F8FAFC',
  ink: '#111827',
  gray: '#6B7280',
  border: '#E5E7EB',
  white: '#FFFFFF',
} as const;

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { kavo },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      // §8.3 type scale 14/16/20/28; `display` is for the marketing page only.
      fontSize: {
        sm: ['14px', { lineHeight: '20px' }],
        base: ['16px', { lineHeight: '24px' }],
        lg: ['20px', { lineHeight: '28px' }],
        xl: ['28px', { lineHeight: '36px', letterSpacing: '-0.01em' }],
        display: ['40px', { lineHeight: '48px', letterSpacing: '-0.02em' }],
        hero: ['56px', { lineHeight: '60px', letterSpacing: '-0.03em' }],
      },
      borderRadius: {
        card: '12px',
        input: '8px',
      },
      boxShadow: {
        sm: '0 1px 2px 0 rgb(15 23 42 / 0.06), 0 1px 3px 0 rgb(15 23 42 / 0.04)',
      },
      keyframes: {
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-up': 'fade-up 180ms ease-out both',
      },
    },
  },
  plugins: [],
} satisfies Config;
