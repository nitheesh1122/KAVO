import { PRIVACY_NOTICE, type UpdatePrefsRequest } from '@kavo/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiRequest } from '../../lib/api';
import { meQueryKey } from '../auth/api';
import { useSession } from '../auth/sessionContext';

/** `/me` account endpoints (DECISIONS.md A15, A16). */
export const accountApi = {
  updatePrefs: (body: UpdatePrefsRequest) =>
    apiRequest<undefined>('/me/prefs', { method: 'PATCH', body }),
  completeOnboarding: () => apiRequest<undefined>('/me/onboarding/complete', { method: 'POST' }),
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
