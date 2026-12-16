import { Check } from 'lucide-react';

import { cn } from '../../lib/cn';

/** Onboarding progress (§8.1 welcome → upload → confirm). State is text + icon, not colour alone. */
export function Stepper({ steps, current }: { steps: readonly string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Setup progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex flex-1 items-center gap-2">
            <span
              className={cn(
                'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                done && 'bg-kavo-emerald-ink text-white',
                active && 'bg-kavo-navy text-white',
                !done && !active && 'bg-slate-200 text-kavo-gray',
              )}
              aria-current={active ? 'step' : undefined}
            >
              {done ? <Check aria-hidden="true" className="h-4 w-4" /> : i + 1}
            </span>
            <span
              className={cn(
                'hidden text-sm font-semibold sm:inline',
                active ? 'text-kavo-navy' : 'text-kavo-gray',
              )}
            >
              {label}
              <span className="sr-only">{done ? ' (done)' : active ? ' (current)' : ''}</span>
            </span>
            {i < steps.length - 1 && (
              <span aria-hidden="true" className="h-0.5 flex-1 rounded-full bg-slate-200" />
            )}
          </li>
        );
      })}
    </ol>
  );
}
