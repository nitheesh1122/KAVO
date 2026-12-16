import { ArrowRight, BarChart3, FileUp, Tags } from 'lucide-react';
import { Link } from 'react-router';

import { OnboardingLayout } from '../../components/domain/OnboardingLayout';
import { buttonClasses } from '../../components/ui/buttonClasses';
import { IconBubble } from '../../components/ui/IconBubble';
import { useSession } from '../../features/auth/sessionContext';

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

/** First onboarding step (§8.1: welcome → upload → confirm → app). */
export function WelcomePage() {
  const { me } = useSession();

  return (
    <OnboardingLayout step={0}>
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

      <Link
        to="/onboarding/upload"
        className={buttonClasses('primary', 'lg', 'mt-8 w-full sm:w-auto')}
      >
        Let’s start
        <ArrowRight aria-hidden="true" className="h-5 w-5" />
      </Link>
    </OnboardingLayout>
  );
}
