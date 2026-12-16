import { FileUp, PiggyBank, Wallet } from 'lucide-react';
import type { ReactNode } from 'react';

import { Logo } from '../../components/domain/Logo';
import { Stepper } from '../../components/domain/Stepper';
import { Alert } from '../../components/ui/Alert';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { CurrencyText } from '../../components/ui/CurrencyText';
import { EmptyState } from '../../components/ui/EmptyState';
import { IconBubble } from '../../components/ui/IconBubble';
import { Skeleton } from '../../components/ui/Skeleton';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/toastContext';
import { PasswordChecklist } from '../../features/auth/PasswordChecklist';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4">
      <h2 className="text-lg font-bold text-kavo-navy">{title}</h2>
      {children}
    </section>
  );
}

/** Development-only component gallery (`/dev/ui`); excluded from production builds. */
export function UiGalleryPage() {
  const toast = useToast();
  return (
    <main className="mx-auto max-w-5xl space-y-12 px-4 py-10 sm:px-6">
      <div className="flex items-center justify-between">
        <Logo />
        <Badge tone="warning">Dev only</Badge>
      </div>
      <h1 className="text-xl font-extrabold text-kavo-navy">Kavo UI</h1>

      <Section title="Type scale (14 / 16 / 20 / 28)">
        <p className="text-xl font-extrabold text-kavo-navy">28 — Understand your money</p>
        <p className="text-lg font-bold">20 — Section heading</p>
        <p className="text-base">16 — Body text for reading comfortably.</p>
        <p className="text-sm text-kavo-gray">14 — Secondary and helper text.</p>
      </Section>

      <Section title="Buttons">
        <div className="flex flex-wrap gap-3">
          <Button>Primary</Button>
          <Button variant="navy">Navy</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Delete</Button>
          <Button loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <Button size="lg">Large</Button>
        </div>
      </Section>

      <Section title="Amounts (₹, tabular, never colour alone)">
        <Card className="num space-y-2">
          <p>
            <CurrencyText amountMinor={12_450_000} />
          </p>
          <p>
            <CurrencyText amountMinor={-987_650} />
          </p>
          <p>
            <CurrencyText amountMinor={0} />
          </p>
          <p>
            <CurrencyText amountMinor={-987_650} hidden />
          </p>
        </Card>
      </Section>

      <Section title="Badges & icon bubbles">
        <div className="flex flex-wrap gap-2">
          <Badge>Neutral</Badge>
          <Badge tone="success">On track</Badge>
          <Badge tone="warning">Watch</Badge>
          <Badge tone="danger">Over</Badge>
          <Badge tone="info">Needs review</Badge>
          <Badge tone="navy">You</Badge>
        </div>
        <div className="flex gap-3">
          <IconBubble icon={Wallet} tone="emerald" />
          <IconBubble icon={PiggyBank} tone="amber" />
          <IconBubble icon={FileUp} tone="blue" />
          <IconBubble icon={Wallet} tone="coral" />
          <IconBubble icon={Wallet} tone="navy" />
        </div>
      </Section>

      <Section title="Alerts & toasts">
        <Alert tone="success" title="Statement imported">
          85 transactions added.
        </Alert>
        <Alert tone="info">Categorisation is paused — new items will wait for review.</Alert>
        <Alert tone="warning">3 transactions need a quick look.</Alert>
        <Alert tone="error">We couldn’t read that file.</Alert>
        <Button
          variant="secondary"
          onClick={() => toast({ tone: 'success', title: 'Saved', body: 'Your changes are in.' })}
        >
          Show a toast
        </Button>
      </Section>

      <Section title="Form fields">
        <Card className="grid gap-5 md:grid-cols-2">
          <TextField label="Email" placeholder="you@example.com" />
          <TextField
            label="Email"
            defaultValue="not-an-email"
            error="Enter a valid email address"
          />
          <TextField
            label="Password"
            type="password"
            defaultValue="blue-river"
            hint={<PasswordChecklist value="blue-river" />}
          />
          <TextField label="Disabled" disabled defaultValue="Read only" />
        </Card>
      </Section>

      <Section title="Stepper">
        <Stepper steps={['Welcome', 'Upload', 'Confirm']} current={1} />
      </Section>

      <Section title="Loading & empty states">
        <Card className="space-y-3" aria-busy="true">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </Card>
        <Card>
          <EmptyState icon={FileUp} tone="blue" title="Nothing to show yet">
            Upload a statement to get started.
          </EmptyState>
        </Card>
      </Section>
    </main>
  );
}
