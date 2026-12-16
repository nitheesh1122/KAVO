import { cn } from '../../lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'navy';
export type ButtonSize = 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  // White text needs the -ink shade for AA (DECISIONS.md D1).
  primary: 'bg-kavo-emerald-ink text-white shadow-sm hover:bg-kavo-emerald-deep',
  navy: 'bg-kavo-navy text-white shadow-sm hover:bg-kavo-navy-soft',
  secondary: 'border border-kavo-border bg-white text-kavo-ink shadow-sm hover:bg-kavo-bg',
  ghost: 'text-kavo-navy hover:bg-kavo-navy/5',
  danger: 'bg-kavo-coral-ink text-white shadow-sm hover:bg-red-800',
};

const SIZES: Record<ButtonSize, string> = {
  md: 'h-10 px-4 text-sm',
  lg: 'h-12 px-6 text-base',
};

/** Shared by `Button` and link-styled-as-button elements. */
export function buttonClasses(
  variant: ButtonVariant = 'primary',
  size: ButtonSize = 'md',
  extra?: string,
): string {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 rounded-full font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60',
    VARIANTS[variant],
    SIZES[size],
    extra,
  );
}
