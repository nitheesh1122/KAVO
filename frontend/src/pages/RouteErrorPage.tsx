import { TriangleAlert } from 'lucide-react';
import { Link, useRouteError } from 'react-router';

import { Button } from '../components/ui/Button';
import { buttonClasses } from '../components/ui/buttonClasses';
import { EmptyState } from '../components/ui/EmptyState';

/**
 * Route-level error boundary (FE-1). A render error in a page — or a failed
 * lazy chunk after a deploy — shows a recoverable screen instead of a blank
 * one. It depends on no session or toast context, because at the root level
 * those providers are the part that failed to render. The error itself is
 * never shown: it can contain financial data from the page.
 */
export function RouteErrorPage({ inApp = false }: { inApp?: boolean }) {
  const error = useRouteError();
  if (import.meta.env.DEV) console.error(error);

  // Inside the app shell the layout already provides <main>.
  const Wrapper = inApp ? 'div' : 'main';
  return (
    <Wrapper
      className={
        inApp
          ? 'flex items-center justify-center px-4 py-16'
          : 'flex min-h-screen items-center justify-center bg-kavo-bg px-4'
      }
    >
      <EmptyState
        icon={TriangleAlert}
        tone="amber"
        headingLevel={1}
        title="Something went wrong"
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={() => window.location.reload()}>Reload the page</Button>
            <Link
              to={inApp ? '/app/dashboard' : '/'}
              className={buttonClasses('secondary')}
              reloadDocument
            >
              {inApp ? 'Go to the dashboard' : 'Go to the home page'}
            </Link>
          </div>
        }
      >
        This page hit an unexpected problem. Your data is safe — reloading usually fixes it.
      </EmptyState>
    </Wrapper>
  );
}
