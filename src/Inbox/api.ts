import { get, patchMutation, putMutation } from '../data/apiClient';

export type TaskReminderEntry = {
  type: 'task_due';
  taskId: string;
  taskTitle: string;
  tripId: string;
  tripTitle: string;
  timeZone: string;
  dueAt: number;
  leadMinutes: number;
};

type TaskReminder = {
  leadMinutes: number | null;
  dismissed: boolean;
};

export const reminderPath = (taskId: string) =>
  `/api/tasks/${encodeURIComponent(taskId)}/reminder`;

export function getInbox() {
  return get<{ items: TaskReminderEntry[] }>('/api/inbox');
}

export function getTaskReminder(taskId: string) {
  return get<TaskReminder>(reminderPath(taskId));
}

export function saveTaskReminder(taskId: string, leadMinutes: number | null) {
  return putMutation<TaskReminder>(reminderPath(taskId), { leadMinutes });
}

export function dismissTaskReminder(item: TaskReminderEntry) {
  return patchMutation<{ ok: boolean }>(
    `/api/inbox/task-reminders/${encodeURIComponent(item.taskId)}/dismiss`,
    { dueAt: item.dueAt, leadMinutes: item.leadMinutes },
  );
}
