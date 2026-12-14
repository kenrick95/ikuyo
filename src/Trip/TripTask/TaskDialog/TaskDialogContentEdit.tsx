import { Dialog, Spinner, Text } from '@radix-ui/themes';
import { useCallback } from 'react';
import type { DialogContentProps } from '../../../Dialog/DialogRoute';
import { isOpenTaskStatus } from '../../../Task/TaskStatus';
import {
  canConfigureTaskReminders,
  canModifyTripContent,
} from '../../permissions';
import { useTrip, useTripTaskList } from '../../store/hooks';
import type { TripSliceTask } from '../../store/types';
import { TaskForm } from '../TaskForm/TaskForm';
import { TaskDialogMode } from './TaskDialogMode';

export function TaskDialogContentEdit({
  data: task,
  setMode,
  dialogContentProps,
  DialogTitleSection,
}: DialogContentProps<TripSliceTask>) {
  const taskList = useTripTaskList(task?.taskListId ?? '');
  const { trip } = useTrip(taskList?.tripId);
  const canEditTask = canModifyTripContent(trip);
  const canConfigureReminder = canConfigureTaskReminders(trip);
  const canEditReminderOnly =
    canConfigureReminder &&
    task?.dueAt != null &&
    isOpenTaskStatus(task.status);

  const backToViewMode = useCallback(() => {
    setMode(TaskDialogMode.View);
  }, [setMode]);

  return (
    <Dialog.Content {...dialogContentProps} aria-describedby={undefined}>
      <DialogTitleSection
        title={canEditTask ? 'Edit Task' : 'Edit Task Reminder'}
      />
      {!task || !trip ? (
        <Spinner />
      ) : canEditTask || canEditReminderOnly ? (
        <TaskForm
          key={`${task.id}:${canEditTask}:${canConfigureReminder}`}
          task={task}
          tripTimeZone={trip.timeZone}
          canConfigureReminder={canConfigureReminder}
          reminderOnly={!canEditTask}
          onFormCancel={backToViewMode}
          onFormSuccess={backToViewMode}
        />
      ) : (
        <Text size="2">This task is read-only.</Text>
      )}
    </Dialog.Content>
  );
}
