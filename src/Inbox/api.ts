import { apiRequest, deleteMutation, patchMutation } from '../data/apiClient';

type ReminderSource = {
  type: 'task_due';
  taskId: string;
  taskTitle: string;
  tripId: string;
  tripTitle: string;
  timeZone: string;
  dueAt: number;
};

export type ActiveReminder = ReminderSource & {
  leadMinutes: number;
  dismissalId: null;
};

export type DismissedReminder = ReminderSource & {
  leadMinutes: null;
  dismissalId: number;
  dismissedAt: number | null;
};

export type TaskReminderEntry = ActiveReminder | DismissedReminder;
export type InboxView = 'active' | 'dismissed';
export type InboxPage = {
  items: TaskReminderEntry[];
  nextCursor: string | null;
};

export function getInbox(
  view: InboxView,
  limit: number,
  cursor: string | null,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ view, limit: String(limit) });
  if (cursor) params.set('cursor', cursor);
  return apiRequest<InboxPage>(`/api/inbox?${params}`, { signal });
}

export function dismissTaskReminder(item: ActiveReminder) {
  return patchMutation<{ dismissalId: number | null }>(
    `/api/inbox/task-reminders/${encodeURIComponent(item.taskId)}/dismiss`,
    { dueAt: item.dueAt, leadMinutes: item.leadMinutes },
  );
}

export function undoDismissal(id: number) {
  return deleteMutation<{ restored: boolean }>(
    `/api/inbox/task-reminder-dismissals/${id}`,
  );
}
