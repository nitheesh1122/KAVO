import { PRIVACY_NOTICE } from '@kavo/shared';
import { Check, Clock, Lock } from 'lucide-react';

import { IconBubble } from '../ui/IconBubble';

/**
 * Renders the shared privacy wording (§9.6). The text lives in
 * `shared/constants/privacy.ts` so this page, the pre-upload notice and
 * `GET /me/privacy` can never disagree.
 */
export function PrivacyNotice() {
  return (
    <div className="space-y-6">
      <div>
        <p className="text-lg font-bold text-kavo-navy">{PRIVACY_NOTICE.headline}</p>
        <p className="mt-2 text-base text-kavo-gray">{PRIVACY_NOTICE.summary}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section aria-labelledby="privacy-sent" className="rounded-card bg-kavo-blue-tint p-5">
          <h2 id="privacy-sent" className="text-base font-bold text-kavo-navy">
            What is sent to {PRIVACY_NOTICE.processor}
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-kavo-ink">
            {PRIVACY_NOTICE.sent.map((item) => (
              <li key={item} className="flex gap-2">
                <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-kavo-blue-ink" />
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="privacy-never" className="rounded-card bg-kavo-emerald-tint p-5">
          <h2 id="privacy-never" className="text-base font-bold text-kavo-navy">
            What is never sent
          </h2>
          <ul className="mt-3 space-y-2 text-sm text-kavo-ink">
            {PRIVACY_NOTICE.neverSent.map((item) => (
              <li key={item} className="flex gap-2">
                <Lock
                  aria-hidden="true"
                  className="mt-0.5 h-4 w-4 shrink-0 text-kavo-emerald-ink"
                />
                {item}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section aria-labelledby="privacy-retention" className="flex gap-4">
        <IconBubble icon={Clock} tone="amber" size="sm" />
        <div>
          <h2 id="privacy-retention" className="text-base font-bold text-kavo-navy">
            How long it is kept
          </h2>
          <ul className="mt-2 space-y-1 text-sm text-kavo-gray">
            {PRIVACY_NOTICE.retention.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
