import { FileUp } from 'lucide-react';
import { Link } from 'react-router';

import { buttonClasses } from '../../components/ui/buttonClasses';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';

/** Empty state only: dashboard data and charts land in Phase C (§11). */
export function DashboardPage() {
  return (
    <section>
      <p className="text-sm font-semibold text-kavo-gray">Welcome back 👋</p>
      <h1 className="text-xl font-extrabold text-kavo-navy">Dashboard</h1>
      <Card className="mt-6">
        <EmptyState
          icon={FileUp}
          tone="blue"
          title="Your charts are on the way"
          action={
            <Link to="/app/uploads" className={buttonClasses('primary')}>
              Upload a statement
            </Link>
          }
        >
          Income, spending and trends will appear here. Meanwhile you can add more statements.
        </EmptyState>
      </Card>
    </section>
  );
}
