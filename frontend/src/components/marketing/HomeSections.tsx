import { PRIVACY_NOTICE } from '@kavo/shared';
import { ArrowRight, Check, ChevronDown, Lock, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { buttonClasses } from '../ui/buttonClasses';
import { IconBubble } from '../ui/IconBubble';
import { cn } from '../../lib/cn';
import { CONTACT_EMAIL } from '../../lib/site';
import { FAQ, FEATURES, PROMISES, STEPS } from './homeContent';
import { BrowserFrame, DashboardPreview } from './Previews';

/* The marketing page's sections, top to bottom (SMELL-3: split out of pages/HomePage.tsx). */

function Section({
  id,
  className,
  children,
}: {
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-title` : undefined}
      className={cn('scroll-mt-20 py-20 sm:py-24', className)}
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
    </section>
  );
}

/** Headline, calls to action and the dashboard preview. */
export function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 -z-0 h-[560px] bg-gradient-to-b from-kavo-emerald-tint via-kavo-bg to-white"
      />
      <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 lg:grid-cols-[1.3fr_1fr] lg:pt-24">
        <div className="animate-fade-up">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-kavo-emerald/30 bg-white px-3 py-1 text-sm font-semibold text-kavo-emerald-deep">
            <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            Made for Indian bank statements
          </p>
          <h1 className="mt-6 text-display font-extrabold text-kavo-navy sm:text-hero lg:text-[52px] lg:leading-[58px]">
            Understand your money,
            <br />
            <span className="text-kavo-emerald-ink">minus the spreadsheet.</span>
          </h1>
          <p className="mt-5 max-w-lg text-lg text-kavo-navy-soft">
            Upload a bank statement and Kavo sorts every transaction, shows where the month went and
            asks you only about the ones it isn’t sure of.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link to="/register" className={buttonClasses('primary', 'lg')}>
              Create a free account
              <ArrowRight aria-hidden="true" className="h-5 w-5" />
            </Link>
            <a href="#how" className={buttonClasses('secondary', 'lg')}>
              See how it works
            </a>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-kavo-navy-soft">
            {['Free', 'No bank login', 'Works on any device'].map((t) => (
              <li key={t} className="inline-flex items-center gap-1.5">
                <Check aria-hidden="true" className="h-4 w-4 text-kavo-emerald-ink" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto w-full max-w-lg">
          <BrowserFrame label="Example of the Kavo dashboard">
            <DashboardPreview />
          </BrowserFrame>
        </div>
      </div>
    </section>
  );
}

/** The three promises strip. */
export function Promises() {
  return (
    <section aria-label="Our promises" className="border-y border-kavo-border bg-kavo-bg">
      <ul className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:px-6 md:grid-cols-3">
        {PROMISES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex gap-4">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-kavo-navy shadow-sm">
              <Icon aria-hidden="true" className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-kavo-navy">{title}</h2>
              <p className="text-sm text-kavo-gray">{text}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Alternating feature rows with example visuals. */
export function Features() {
  return (
    <Section>
      <div className="space-y-24">
        {FEATURES.map((f, i) => (
          <div key={f.title} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
            <div className={cn(i % 2 === 1 && 'lg:order-2')}>
              <p className="text-sm font-bold uppercase tracking-wide text-kavo-emerald-ink">
                {f.eyebrow}
              </p>
              <h2 className="mt-3 text-xl font-extrabold text-kavo-navy sm:text-display">
                {f.title}
              </h2>
              <p className="mt-4 text-base text-kavo-navy-soft sm:text-lg">{f.text}</p>
              <ul className="mt-6 space-y-2">
                {f.points.map((p) => (
                  <li
                    key={p}
                    className="flex items-center gap-2 text-sm font-semibold text-kavo-ink"
                  >
                    <Check aria-hidden="true" className="h-4 w-4 text-kavo-emerald-ink" />
                    {p}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex justify-center rounded-[28px] bg-kavo-bg px-6 py-10 sm:px-10">
              {f.visual}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

/** Three steps from CSV to dashboard. */
export function HowItWorks() {
  return (
    <Section id="how" className="bg-kavo-bg">
      <div className="max-w-2xl">
        <h2 id="how-title" className="text-xl font-extrabold text-kavo-navy sm:text-display">
          Three steps. About a minute.
        </h2>
        <p className="mt-3 text-lg text-kavo-navy-soft">
          No apps to link, no forms to fill. Just the statement you already have.
        </p>
      </div>
      <ol className="mt-12 grid gap-6 md:grid-cols-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="rounded-card bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <IconBubble icon={step.icon} tone={step.tone} />
              <span className="text-display font-extrabold text-slate-200" aria-hidden="true">
                {i + 1}
              </span>
            </div>
            <h3 className="mt-4 text-lg font-bold text-kavo-navy">
              <span className="sr-only">Step {i + 1}: </span>
              {step.title}
            </h3>
            <p className="mt-1 text-sm text-kavo-gray">{step.text}</p>
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** What is and isn’t sent, from the shared privacy notice. */
export function PrivacySection() {
  return (
    <Section id="privacy">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.2fr]">
        <div>
          <IconBubble icon={ShieldCheck} tone="navy" />
          <h2
            id="privacy-title"
            className="mt-5 text-xl font-extrabold text-kavo-navy sm:text-display"
          >
            Your money stays your business.
          </h2>
          <p className="mt-4 text-lg text-kavo-navy-soft">{PRIVACY_NOTICE.summary}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-card bg-kavo-blue-tint p-6">
            <h3 className="text-base font-bold text-kavo-navy">
              What we send to sort your transactions
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-kavo-ink">
              {PRIVACY_NOTICE.sent.map((item) => (
                <li key={item} className="flex gap-2">
                  <Check
                    aria-hidden="true"
                    className="mt-0.5 h-4 w-4 shrink-0 text-kavo-blue-ink"
                  />
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-card bg-kavo-emerald-tint p-6">
            <h3 className="text-base font-bold text-kavo-navy">What never leaves Kavo</h3>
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
          </div>
        </div>
      </div>
    </Section>
  );
}

/** Frequently asked questions. */
export function Faq() {
  return (
    <Section id="faq" className="bg-kavo-bg">
      <div className="grid gap-10 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <h2 id="faq-title" className="text-xl font-extrabold text-kavo-navy sm:text-display">
            Questions, answered.
          </h2>
          <p className="mt-3 text-base text-kavo-navy-soft">
            Something else on your mind? Write to{' '}
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="font-semibold text-kavo-blue-ink hover:underline"
            >
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </div>
        <div className="divide-y divide-kavo-border rounded-card border border-kavo-border bg-white">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="group px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-bold text-kavo-navy">
                {q}
                <ChevronDown
                  aria-hidden="true"
                  className="h-5 w-5 shrink-0 text-kavo-gray transition-transform group-open:rotate-180"
                />
              </summary>
              <p className="mt-2 text-sm text-kavo-navy-soft">{a}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
}

/** Final call to action. */
export function ClosingCta() {
  return (
    <section className="px-4 py-20 sm:px-6">
      <div className="mx-auto max-w-6xl overflow-hidden rounded-[28px] bg-kavo-navy px-8 py-14 text-center sm:px-14">
        <h2 className="text-xl font-extrabold text-white sm:text-display">
          Your next statement is already waiting.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-lg text-slate-200">
          Create an account, upload it, and see where last month went. It takes about a minute.
        </p>
        <Link to="/register" className={buttonClasses('primary', 'lg', 'mt-8')}>
          Create a free account
          <ArrowRight aria-hidden="true" className="h-5 w-5" />
        </Link>
      </div>
    </section>
  );
}
