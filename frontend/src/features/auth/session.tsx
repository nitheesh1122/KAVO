import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

import { refreshSession, setAccessToken } from '../../lib/api';
import { authApi, meQueryKey } from './api';
import { SessionContext, type SessionStatus } from './sessionContext';

/** Fetches the profile; a failure that survives the silent refresh ends the session. */
async function fetchMe() {
  try {
    return await authApi.me();
  } catch (err) {
    setAccessToken(null);
    throw err;
  }
}

/**
 * Holds the signed-in state. On load it tries the refresh cookie once to
 * restore a session (the access token never survives a reload by design).
 * The profile is server state, fetched with TanStack Query.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<SessionStatus>('restoring');

  useEffect(() => {
    let active = true;
    void refreshSession().then((ok) => {
      if (active) setStatus(ok ? 'signed-in' : 'signed-out');
    });
    return () => {
      active = false;
    };
  }, []);

  const meQuery = useQuery({
    queryKey: meQueryKey,
    queryFn: fetchMe,
    enabled: status === 'signed-in',
    staleTime: 60_000,
    retry: false,
  });

  const signIn = useCallback(
    async (accessToken: string) => {
      setAccessToken(accessToken);
      await queryClient.fetchQuery({ queryKey: meQueryKey, queryFn: fetchMe });
      setStatus('signed-in');
    },
    [queryClient],
  );

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setAccessToken(null);
      queryClient.clear();
      setStatus('signed-out');
    }
  }, [queryClient]);

  const effective: SessionStatus =
    status === 'signed-in' && meQuery.isError ? 'signed-out' : status;

  return (
    <SessionContext.Provider value={{ status: effective, me: meQuery.data, signIn, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}
