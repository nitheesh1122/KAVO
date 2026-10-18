import type { Config } from 'tailwindcss';

// Palette decided in KAVO_SYSTEMS_DESIGN.md §8.3. Colour is never the sole signal.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        kavo: {
          navy: '#1E293B',
          emerald: '#10B981',
          coral: '#EF4444',
          bg: '#F8FAFC',
          ink: '#111827',
          gray: '#6B7280',
          border: '#E5E7EB',
          blue: '#3B82F6',
          amber: '#F59E0B',
        },
      },
      borderRadius: {
        card: '12px',
        input: '8px',
      },
    },
  },
  plugins: [],
} satisfies Config;
