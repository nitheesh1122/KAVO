/** D6 priority labels, lowest first. */
export const REMINDER_PRIORITIES = ['low', 'medium', 'high'] as const;
export type ReminderPriority = (typeof REMINDER_PRIORITIES)[number];

/** A flagged monthly bill (a read model over transactions — no collection, §5). */
export interface ReminderView {
  transactionId: string;
  description: string;
  category: string;
  amountMinor: number;
  /** The next due date on or after today (UTC midnight ISO). */
  nextDueDate: string;
  daysUntilDue: number;
  /** A payment to the same merchant has posted since the previous due date. */
  paidThisCycle: boolean;
  priority: ReminderPriority | null;
  /** Jev judged this worth surfacing now. */
  surfaced: boolean;
}

export interface RemindersResponse {
  dueSoon: ReminderView[];
  all: ReminderView[];
  /** True when Jev could not judge which reminders are due soon. */
  degraded: boolean;
}
