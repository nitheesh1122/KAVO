import type { RemindersResponse } from '@kavo/shared';
import { useQuery } from '@tanstack/react-query';

import { apiRequest } from '../../lib/api';

export const reminderKeys = { all: ['reminders'] as const };

/** `{ dueSoon, all }` — D6 decides what is due soon; everything is always in `all`. */
export function useReminders() {
  return useQuery({
    queryKey: reminderKeys.all,
    queryFn: () => apiRequest<RemindersResponse>('/reminders'),
  });
}
