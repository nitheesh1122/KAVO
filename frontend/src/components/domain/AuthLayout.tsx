import { Lock, ShieldCheck, Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { IconBubble } from '../ui/IconBubble';
import { Logo } from './Logo';

const PROMISES = [
  { icon: Lock, text: 'No bank login, ever — you upload a statement you downloaded.' },
  {
    icon: ShieldCheck,
    text: 'Only transaction descriptions are processed outside Kavo. Never amounts.',
  },
  { icon: Sparkles, text: 'Categories sorted for you, and you always get the final say.' },
] as const;

/**
 * Auth screens: a friendly brand panel beside the form on desktop; on phones
 * the form comes first and the panel is dropped to keep the flow short.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-kavo-bg">
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between overflow-hidden bg-kavo-navy p-10 text-white lg:flex">
        <div
          aria-hidden="true"
          className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-kavo-emerald/20 blur-2xl"
        />
        <div
          aria-hidden="true"
          className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-kavo-blue/20 blur-2xl"
        />
        <Link to="/" className="relative w-fit">
          <Logo tone="light" />
        </Link>
        <div className="relative">
          <p className="text-xl font-bold leading-snug">Understand your money in under a minute.</p>
          <ul className="mt-8 space-y-5">
            {PROMISES.map(({ icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-base text-slate-200">
                <IconBubble icon={icon} tone="navy" size="sm" className="bg-white/10" />
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-slate-300">Made for statements from Indian banks.</p>
      </aside>

      <main className="flex flex-1 flex-col items-center justify-center px-4 py-10 sm:px-8">
        <Link to="/" className="mb-8 lg:hidden">
          <Logo />
        </Link>
        <div className="w-full max-w-sm animate-fade-up">
          <h1 className="text-xl font-extrabold text-kavo-navy">{title}</h1>
          {subtitle && <p className="mt-1.5 text-base text-kavo-gray">{subtitle}</p>}
          <div className="mt-8">{children}</div>
          {footer && <div className="mt-8 text-center text-sm text-kavo-gray">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
