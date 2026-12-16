import { PRIVACY_NOTICE } from '@kavo/shared';
import { BarChart3, FileUp, Lock, ShieldCheck, Sparkles, Tags } from 'lucide-react';
import { Link } from 'react-router';

import { Logo } from '../components/domain/Logo';
import { buttonClasses } from '../components/ui/buttonClasses';
import { CurrencyText } from '../components/ui/CurrencyText';
import { IconBubble } from '../components/ui/IconBubble';

const STEPS = [
  {
    icon: FileUp,
    tone: 'blue',
    title: 'Upload a statement',
    text: 'Download a CSV from your bank and drop it in. That’s the only thing Kavo ever needs.',
  },
  {
    icon: Tags,
    tone: 'amber',
    title: 'We sort it out',
    text: 'Every transaction gets a category. Anything we’re unsure about, we ask you.',
  },
  {
    icon: BarChart3,
    tone: 'emerald',
    title: 'See where it goes',
    text: 'Income, spending and trends at a glance — in under a minute.',
  },
] as const;

/** Illustrative figures for the hero preview only — clearly labelled as an example. */
const EXAMPLE_ROWS = [
  { label: 'Salary', category: 'Income', amountMinor: 8_500_000 },
  { label: 'Groceries', category: 'Food', amountMinor: -342_050 },
  { label: 'Electricity bill', category: 'Bills', amountMinor: -128_000 },
] as const;

/** Marketing (§8.1): one sentence, the trust pitch, a call to action — single scroll. */
export function HomePage() {
  return (
    <div className="min-h-screen bg-kavo-bg">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Link to="/login" className={buttonClasses('ghost')}>
          Sign in
        </Link>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pb-16 pt-8 sm:px-6 md:grid-cols-2 md:pt-16">
          <div className="animate-fade-up">
            <p className="inline-flex items-center gap-1.5 rounded-full bg-kavo-emerald-tint px-3 py-1 text-sm font-semibold text-kavo-emerald-deep">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              Made for Indian bank statements
            </p>
            <h1 className="mt-5 text-xl font-extrabold text-kavo-navy sm:text-display">
              Understand your money in under a minute.
            </h1>
            <p className="mt-4 max-w-md text-base text-kavo-gray sm:text-lg">
              Upload a statement and see exactly where your money goes — without ever giving up your
              bank login.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register" className={buttonClasses('primary', 'lg')}>
                Get started
              </Link>
              <Link to="/login" className={buttonClasses('secondary', 'lg')}>
                I have an account
              </Link>
            </div>
            <p className="mt-4 flex items-center gap-1.5 text-sm text-kavo-gray">
              <Lock aria-hidden="true" className="h-4 w-4" />
              Free · No bank login · Delete your data anytime
            </p>
          </div>

          <figure
            aria-label="Example of the Kavo dashboard"
            className="relative mx-auto w-full max-w-md"
          >
            <div
              aria-hidden="true"
              className="absolute -inset-4 -z-0 rounded-[28px] bg-gradient-to-br from-kavo-emerald-tint via-white to-kavo-blue-tint"
            />
            <div className="relative rounded-card border border-kavo-border bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-kavo-gray">This month</p>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-sm text-kavo-navy-soft">
                  Example
                </span>
              </div>
              <p className="num mt-1 text-xl font-extrabold text-kavo-navy">
                <CurrencyText amountMinor={4_029_950} className="text-xl font-extrabold" />
              </p>
              <p className="text-sm text-kavo-gray">left after spending</p>
              <ul className="mt-5 divide-y divide-kavo-border">
                {EXAMPLE_ROWS.map((row) => (
                  <li key={row.label} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-sm font-semibold text-kavo-ink">{row.label}</p>
                      <p className="text-sm text-kavo-gray">{row.category}</p>
                    </div>
                    <CurrencyText amountMinor={row.amountMinor} className="text-sm" />
                  </li>
                ))}
              </ul>
            </div>
          </figure>
        </section>

        <section aria-labelledby="how" className="bg-white py-16">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 id="how" className="text-xl font-extrabold text-kavo-navy">
              How it works
            </h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="rounded-card bg-kavo-bg p-6">
                  <IconBubble icon={step.icon} tone={step.tone} />
                  <p className="mt-4 text-sm font-semibold text-kavo-gray">Step {i + 1}</p>
                  <h3 className="text-lg font-bold text-kavo-navy">{step.title}</h3>
                  <p className="mt-1 text-sm text-kavo-gray">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section aria-labelledby="trust" className="py-16">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 md:grid-cols-2">
            <div>
              <IconBubble icon={ShieldCheck} tone="navy" />
              <h2 id="trust" className="mt-4 text-xl font-extrabold text-kavo-navy">
                Your money stays your business.
              </h2>
              <p className="mt-3 text-base text-kavo-gray">{PRIVACY_NOTICE.headline}</p>
            </div>
            <div className="rounded-card border border-kavo-border bg-white p-6 shadow-sm">
              <h3 className="text-base font-bold text-kavo-navy">Never leaves Kavo</h3>
              <ul className="mt-3 space-y-2">
                {PRIVACY_NOTICE.neverSent.map((item) => (
                  <li key={item} className="flex gap-2 text-sm text-kavo-ink">
                    <Lock
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-kavo-emerald-ink"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="px-4 pb-16 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 rounded-card bg-kavo-navy p-8 text-white sm:flex-row sm:items-center sm:p-10">
            <div>
              <h2 className="text-xl font-extrabold">Ready when you are.</h2>
              <p className="mt-1 text-slate-200">It takes about a minute to set up.</p>
            </div>
            <Link to="/register" className={buttonClasses('primary', 'lg')}>
              Create your free account
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-kavo-border py-6 text-center text-sm text-kavo-gray">
        © Kavo · Your statements, your call.
      </footer>
    </div>
  );
}
