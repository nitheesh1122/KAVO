import {
  type ChangePasswordRequest,
  type DeleteAccountRequest,
  PRIVACY_NOTICE,
  type UpdatePrefsRequest,
} from '@kavo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiRequest, setAccessToken } from '../../lib/api';
import { meQueryKey } from '../auth/api';
import { useSession } from '../auth/sessionContext';

/** `/me` account endpoints (DECISIONS.md A15, A16). */
export const accountApi = {
  updatePrefs: (body: UpdatePrefsRequest) =>
    apiRequest<undefined>('/me/prefs', { method: 'PATCH', body }),
  completeOnboarding: () => apiRequest<undefined>('/me/onboarding/complete', { method: 'POST' }),
  changePassword: (body: ChangePasswordRequest) =>
    apiRequest<{ accessToken: string }>('/auth/change-password', { method: 'POST', body }),
  /** SEC-5: deletion re-checks the current password. */
  deleteAccount: (body: DeleteAccountRequest) =>
    apiRequest<undefined>('/me', { method: 'DELETE', body }),
};

/** True once the signed-in user has accepted the current privacy notice. */
export function usePrivacyAccepted(): boolean {
  const { me } = useSession();
  return me?.prefs.privacyNoticeVersion === PRIVACY_NOTICE.version;
}

/** Records acceptance of the current notice, then refreshes the profile. */
export function useAcceptPrivacy() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => accountApi.updatePrefs({ privacyNoticeVersion: PRIVACY_NOTICE.version }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meQueryKey }),
  });
}

/** Finishes onboarding; the refreshed profile moves the guards on to the app. */
export function useCompleteOnboarding() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.completeOnboarding,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meQueryKey }),
  });
}

/** The `hide amounts` switch: amounts are masked everywhere in the app. */
export function useUpdatePrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: accountApi.updatePrefs,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: meQueryKey }),
  });
}

/**
 * §9.3: every other session is signed out; this one continues with the new
 * access token (kept in memory only, like every access token).
 */
export function useChangePassword() {
  return useMutation({
    mutationFn: accountApi.changePassword,
    onSuccess: ({ accessToken }) => setAccessToken(accessToken),
  });
}

/** Deletes the account and all its data, then ends the session on this device. */
export function useDeleteAccount() {
  const { signOut } = useSession();
  return useMutation({
    mutationFn: accountApi.deleteAccount,
    onSuccess: () => signOut(),
  });
}
