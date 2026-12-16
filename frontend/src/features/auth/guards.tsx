import { Navigate, Outlet, useLocation } from 'react-router';

import { FullPageSpinner } from '../../components/ui/FullPageSpinner';
import { homeFor, useSession } from './sessionContext';

/** §8.1 guards. Auth pages: signed-in users are sent on to where they belong. */
export function RequireSignedOut() {
  const { status, me } = useSession();
  if (status === 'restoring' || (status === 'signed-in' && !me)) return <FullPageSpinner />;
  if (status === 'signed-in' && me) return <Navigate to={homeFor(me)} replace />;
  return <Outlet />;
}

function useSignedInGate() {
  const { status, me } = useSession();
  const location = useLocation();
  if (status === 'restoring' || (status === 'signed-in' && !me)) {
    return { element: <FullPageSpinner /> };
  }
  if (status === 'signed-out' || !me) {
    return { element: <Navigate to="/login" replace state={{ from: location.pathname }} /> };
  }
  return { me };
}

/** App shell: requires a session and completed onboarding. */
export function RequireOnboarded() {
  const gate = useSignedInGate();
  if (!gate.me) return gate.element;
  if (!gate.me.onboarding.completedAt) return <Navigate to="/onboarding/welcome" replace />;
  return <Outlet />;
}

/** Onboarding: requires a session; finished users go to the app. */
export function RequireOnboarding() {
  const gate = useSignedInGate();
  if (!gate.me) return gate.element;
  if (gate.me.onboarding.completedAt) return <Navigate to="/app/dashboard" replace />;
  return <Outlet />;
}
