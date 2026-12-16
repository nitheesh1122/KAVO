import { Compass } from 'lucide-react';
import { Link } from 'react-router';

import { buttonClasses } from '../components/ui/buttonClasses';
import { EmptyState } from '../components/ui/EmptyState';

export function NotFoundPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-kavo-bg px-4">
      <EmptyState
        icon={Compass}
        tone="amber"
        headingLevel={1}
        title="Page not found"
        action={
          <Link to="/" className={buttonClasses('primary')}>
            Go to the home page
          </Link>
        }
      >
        This page wandered off. Let’s get you back on track.
      </EmptyState>
    </main>
  );
}
