import type { MeResponse } from '@kavo/shared';
import { createContext, useContext } from 'react';

export type SessionStatus = 'restoring' | 'signed-in' | 'signed-out';

export interface SessionValue {
  status: SessionStatus;
  me: MeResponse | undefined;
  /** Call after a successful login with the returned access token. */
  signIn: (accessToken: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const SessionContext = createContext<SessionValue | null>(null);

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside <SessionProvider>');
  return value;
}

/**
 * §8.1 guard: no session → marketing/auth; session without
 * `onboarding.completedAt` → onboarding; otherwise the app.
 */
export function homeFor(me: { onboarding: { completedAt: string | null } }): string {
  return me.onboarding.completedAt ? '/app/dashboard' : '/onboarding/welcome';
}
