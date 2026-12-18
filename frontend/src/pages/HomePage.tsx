import { PRIVACY_NOTICE, STATEMENT_TEMPLATE } from '@kavo/shared';
import {
  ArrowRight,
  BarChart3,
  Check,
  ChevronDown,
  FileUp,
  Gift,
  KeyRound,
  Lock,
  type LucideIcon,
  ShieldCheck,
  Tags,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { Logo } from '../components/domain/Logo';
import { MarketingHeader } from '../components/marketing/MarketingHeader';
import {
  BrowserFrame,
  DashboardPreview,
  DuplicatesPreview,
  InsightsPreview,
  PhoneFrame,
  ReviewPreview,
  TransactionsPreview,
} from '../components/marketing/Previews';
import { buttonClasses } from '../components/ui/buttonClasses';
import { IconBubble } from '../components/ui/IconBubble';
import { cn } from '../lib/cn';
import { CONTACT_EMAIL } from '../lib/site';

const PROMISES: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: KeyRound,
    title: 'No bank login',
    text: 'You upload a statement. That’s all we ever ask for.',
  },
  {
    icon: Lock,
    title: 'Amounts stay with Kavo',
    text: 'Only transaction descriptions are used for sorting — never amounts or your identity.',
  },
  { icon: Gift, title: 'Free to use', text: 'No subscription, no trial that quietly ends.' },
];

const FEATURES: {
  eyebrow: string;
  title: string;
  text: string;
  points: string[];
  visual: ReactNode;
}[] = [
  {
    eyebrow: 'Automatic sorting',
    title: 'Stop copying rows into a spreadsheet.',
    text: 'Every transaction gets a category the moment your statement lands — rent, groceries, the 11pm food order you’d rather not discuss.',
    points: [
      '13 everyday categories',
      'Your own corrections always win',
      'Works with any bank that exports CSV',
    ],
    visual: (
      <PhoneFrame label="Example transactions list">
        <TransactionsPreview />
      </PhoneFrame>
    ),
  },
  {
    eyebrow: 'Honest about doubt',
    title: 'We only ask about the ones we’re unsure of.',
    text: 'When a description could mean two things, Kavo doesn’t guess. It shows you its best options and lets you pick — then sorts the rest from that merchant the same way.',
    points: [
      'One tap to fix',
      '“Apply to similar” for repeat merchants',
      'Nothing is ever silently dropped',
    ],
    visual: <ReviewPreview />,
  },
  {
    eyebrow: 'The whole picture',
    title: 'See the month in one glance.',
    text: 'Income, spending and what’s left, a breakdown by category and six months of trend — plus plain-English lines on what changed.',
    points: [
      'Totals that add up to the paisa',
      'Month-on-month changes',
      'Works on your phone and laptop',
    ],
    visual: (
      <div className="w-full max-w-sm space-y-4">
        <InsightsPreview />
      </div>
    ),
  },
  {
    eyebrow: 'Overlap? Handled.',
    title: 'Upload the same month twice. We’ll notice.',
    text: 'Statements overlap. Kavo recognises transactions it has already seen and skips them, so your totals never double up.',
    points: [
      'Duplicates skipped automatically',
      'Unreadable rows listed with the reason',
      'The file itself is never saved',
    ],
    visual: (
      <div className="w-full max-w-sm rounded-card bg-kavo-bg p-4">
        <p className="mb-3 text-sm font-semibold text-kavo-gray">Example upload result</p>
        <DuplicatesPreview />
      </div>
    ),
  },
];

const STEPS: {
  icon: LucideIcon;
  tone: 'blue' | 'amber' | 'emerald';
  title: string;
  text: string;
}[] = [
  {
    icon: FileUp,
    tone: 'blue',
    title: 'Download a CSV',
    text: 'From your bank’s website or app — look for “Download statement” and pick CSV.',
  },
  {
    icon: Tags,
    tone: 'amber',
    title: 'Drop it into Kavo',
    text: 'We read it, sort every transaction and skip anything you’ve already uploaded.',
  },
  {
    icon: BarChart3,
    tone: 'emerald',
    title: 'See where it went',
    text: 'Check the few we weren’t sure about, then enjoy the view.',
  },
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: 'Which banks does Kavo work with?',
    a: (
      <>
        Any bank that lets you download a statement as a CSV file. If Kavo can’t tell which column
        is which, it asks you once. You can also paste your rows into the Kavo template (
        {STATEMENT_TEMPLATE.headers.join(', ')}) and it is read with no questions at all.
      </>
    ),
  },
  { q: 'Does Kavo cost anything?', a: 'No. Kavo is free to use.' },
  {
    q: 'Do you need my bank login or password?',
    a: 'Never. Kavo only works with statements you choose to upload, and it never asks for bank credentials.',
  },
  {
    q: 'What leaves Kavo when it sorts my transactions?',
    a: (
      <>
        Only the description text of each transaction is sent to our categorisation service — never
        amounts, balances, your name or email. The full list is in the{' '}
        <a href="#privacy" className="font-semibold text-kavo-blue-ink hover:underline">
          privacy section
        </a>
        .
      </>
    ),
  },
  {
    q: 'Is my statement file kept?',
    a: 'No. The file itself is never saved. Its rows are held only while they are imported (at most a day, if we need to ask you about columns); after that Kavo keeps just the transactions it found, so you can see and edit them.',
  },
  {
    q: 'Can I fix a category Kavo got wrong?',
    a: 'Yes — pick the right one in your transactions list. Your choice always wins, and Kavo can sort that merchant’s other transactions the same way.',
  },
];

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

/**
 * Marketing page (§8.1): one scroll — promise, product, trust, questions, CTA.
 * Example figures are labelled as such; every claim describes what Kavo does today.
 */
export function HomePage() {
  return (
    <div className="min-h-screen bg-white">
      <MarketingHeader />

      <main>
        {/* Hero */}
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
                Upload a bank statement and Kavo sorts every transaction, shows where the month went
                and asks you only about the ones it isn’t sure of.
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

        {/* Promises */}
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

        {/* Features */}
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

        {/* How it works */}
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

        {/* Privacy */}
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

        {/* FAQ */}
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

        {/* Closing CTA */}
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
      </main>

      <footer className="border-t border-kavo-border bg-white">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <Logo />
            <p className="mt-3 max-w-xs text-sm text-kavo-gray">
              Bank statements in, clear money picture out. Made in India.
            </p>
          </div>
          <nav aria-label="Product">
            <h2 className="text-sm font-bold text-kavo-navy">Product</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <a href="#how" className="text-kavo-navy-soft hover:text-kavo-navy">
                  How it works
                </a>
              </li>
              <li>
                <a href="#privacy" className="text-kavo-navy-soft hover:text-kavo-navy">
                  Privacy
                </a>
              </li>
              <li>
                <a href="#faq" className="text-kavo-navy-soft hover:text-kavo-navy">
                  FAQ
                </a>
              </li>
            </ul>
          </nav>
          <nav aria-label="Account">
            <h2 className="text-sm font-bold text-kavo-navy">Account</h2>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/register" className="text-kavo-navy-soft hover:text-kavo-navy">
                  Create account
                </Link>
              </li>
              <li>
                <Link to="/login" className="text-kavo-navy-soft hover:text-kavo-navy">
                  Sign in
                </Link>
              </li>
            </ul>
          </nav>
          <div>
            <h2 className="text-sm font-bold text-kavo-navy">Contact</h2>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="mt-3 block text-sm text-kavo-navy-soft hover:text-kavo-navy"
            >
              {CONTACT_EMAIL}
            </a>
          </div>
        </div>
        <div className="border-t border-kavo-border">
          <p className="mx-auto max-w-6xl px-4 py-5 text-sm text-kavo-gray sm:px-6">
            © {new Date().getFullYear()} Kavo. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
