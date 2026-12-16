import { type ReactNode, useState } from 'react';

import { useSession } from '../../features/auth/sessionContext';
import { Button } from '../ui/Button';
import { Logo } from './Logo';
import { Stepper } from './Stepper';

const ONBOARDING_STEPS = ['Welcome', 'Upload', 'Confirm'] as const;

/** Frame shared by the first-run steps (§8.1 welcome → upload → confirm). */
export function OnboardingLayout({ step, children }: { step: number; children: ReactNode }) {
  const { signOut } = useSession();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <div className="min-h-screen bg-kavo-bg">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Button
          variant="ghost"
          loading={signingOut}
          onClick={() => {
            setSigningOut(true);
            void signOut().finally(() => setSigningOut(false));
          }}
        >
          Sign out
        </Button>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-16 sm:px-6">
        <Stepper steps={ONBOARDING_STEPS} current={step} />
        <div className="mt-8 rounded-card border border-kavo-border bg-white p-5 shadow-sm animate-fade-up sm:p-8">
          {children}
        </div>
      </main>
    </div>
  );
}
