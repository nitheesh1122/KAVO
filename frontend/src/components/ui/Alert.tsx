import { AlertCircle, CheckCircle2, Info, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '../../lib/cn';

export type Tone = 'error' | 'success' | 'info' | 'warning';

const TONES: Record<Tone, { box: string; Icon: typeof Info; label: string }> = {
  error: { box: 'bg-kavo-coral-tint text-kavo-coral-ink', Icon: AlertCircle, label: 'Error' },
  success: {
    box: 'bg-kavo-emerald-tint text-kavo-emerald-deep',
    Icon: CheckCircle2,
    label: 'Done',
  },
  info: { box: 'bg-kavo-blue-tint text-kavo-blue-ink', Icon: Info, label: 'Note' },
  warning: { box: 'bg-kavo-amber-tint text-kavo-amber-ink', Icon: TriangleAlert, label: 'Warning' },
};

export function Alert({
  tone,
  title,
  children,
}: {
  tone: Tone;
  title?: string;
  children?: ReactNode;
}) {
  const { box, Icon, label } = TONES[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('flex gap-3 rounded-card px-4 py-3 text-sm animate-fade-up', box)}
    >
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
      <span className="sr-only">{label}: </span>
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}
