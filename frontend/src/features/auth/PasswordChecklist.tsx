import { PASSWORD_MESSAGES, passwordSchema } from '@kavo/shared';
import { Check, Circle } from 'lucide-react';

import { cn } from '../../lib/cn';

const RULES = [
  { message: PASSWORD_MESSAGES.tooShort, label: 'At least 8 characters' },
  { message: PASSWORD_MESSAGES.needsLetter, label: 'A letter' },
  { message: PASSWORD_MESSAGES.needsDigit, label: 'A number' },
] as const;

/**
 * Live rule checklist for new passwords. It runs the shared policy schema, so it
 * can never disagree with the server (§9.3). Each rule shows an icon and text,
 * not just a colour change.
 */
export function PasswordChecklist({ value }: { value: string }) {
  const result = passwordSchema.safeParse(value);
  const failing = new Set(result.success ? [] : result.error.issues.map((i) => i.message));

  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Password requirements">
      {RULES.map(({ message, label }) => {
        const met = value.length > 0 && !failing.has(message);
        return (
          <li
            key={label}
            className={cn(
              'flex items-center gap-1.5 text-sm',
              met ? 'text-kavo-emerald-ink' : 'text-kavo-gray',
            )}
          >
            {met ? (
              <Check aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Circle aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {label}
            <span className="sr-only">{met ? '(done)' : '(not yet)'}</span>
          </li>
        );
      })}
    </ul>
  );
}
