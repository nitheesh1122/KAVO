import { BarChart3, FileUp, Tags } from 'lucide-react';
import { useState } from 'react';

import { Logo } from '../../components/domain/Logo';
import { Stepper } from '../../components/domain/Stepper';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { IconBubble } from '../../components/ui/IconBubble';
import { useSession } from '../../features/auth/sessionContext';

const STEPS = ['Welcome', 'Upload', 'Confirm'] as const;

const POINTS = [
  {
    icon: FileUp,
    tone: 'blue',
    title: 'Upload a statement',
    text: 'Download a CSV from your bank — Kavo never asks for your bank login.',
  },
  {
    icon: Tags,
    tone: 'amber',
    title: 'Check what we found',
    text: 'We sort each transaction and show you the ones we’re least sure about first.',
  },
  {
    icon: BarChart3,
    tone: 'emerald',
    title: 'Understand your money',
    text: 'Income, spending and trends, all in one place.',
  },
] as const;

/**
 * First onboarding step (§8.1: welcome → upload → confirm → app). The upload and
 * confirm steps, which complete onboarding, land in Phase B.
 */
export function WelcomePage() {
  const { me, signOut } = useSession();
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
        <Stepper steps={STEPS} current={0} />

        <div className="mt-8 rounded-card border border-kavo-border bg-white p-6 shadow-sm animate-fade-up sm:p-8">
          <p className="text-sm font-semibold text-kavo-emerald-ink">Hi there 👋</p>
          <h1 className="mt-1 text-xl font-extrabold text-kavo-navy">Welcome to Kavo</h1>
          <p className="mt-1 text-sm text-kavo-gray">Signed in as {me?.email}</p>

          <ul className="mt-8 space-y-6">
            {POINTS.map((p) => (
              <li key={p.title} className="flex gap-4">
                <IconBubble icon={p.icon} tone={p.tone} />
                <div>
                  <h2 className="text-base font-bold text-kavo-navy">{p.title}</h2>
                  <p className="text-sm text-kavo-gray">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="mt-8">
            <Alert tone="info" title="Statement upload is on its way">
              It isn’t available in this build yet — we’ll pick up right here once it is.
            </Alert>
          </div>
        </div>
      </main>
    </div>
  );
}
