import { FileUp } from 'lucide-react';

import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';

/** Empty state only: dashboard data and charts land in Phase C (§11). */
export function DashboardPage() {
  return (
    <section>
      <p className="text-sm font-semibold text-kavo-gray">Welcome back 👋</p>
      <h1 className="text-xl font-extrabold text-kavo-navy">Dashboard</h1>
      <Card className="mt-6">
        <EmptyState icon={FileUp} tone="blue" title="Nothing to show yet">
          Your income, spending and trends will appear here once you upload a bank statement.
        </EmptyState>
      </Card>
    </section>
  );
}
