import { STATEMENT_TEMPLATE } from '@kavo/shared';
import { BarChart3, FileUp, Gift, KeyRound, Lock, type LucideIcon, Tags } from 'lucide-react';
import type { ReactNode } from 'react';

import {
  DuplicatesPreview,
  InsightsPreview,
  PhoneFrame,
  ReviewPreview,
  TransactionsPreview,
} from './Previews';

/* Copy for the marketing page (SMELL-3: split out of pages/HomePage.tsx). */

export const PROMISES: { icon: LucideIcon; title: string; text: string }[] = [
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

export const FEATURES: {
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

export const STEPS: {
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

export const FAQ: { q: string; a: ReactNode }[] = [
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
