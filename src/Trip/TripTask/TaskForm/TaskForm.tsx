import {
  Button,
  Flex,
  Select,
  Text,
  TextArea,
  TextField,
} from '@radix-ui/themes';
import { useCallback, useId, useMemo, useState } from 'react';
import { DateTimePicker } from '../../../common/DatePicker2/DateTimePicker';
import { DateTimePickerMode } from '../../../common/DatePicker2/DateTimePickerMode';
import { dangerToken } from '../../../common/ui';
import { canWrite } from '../../../data/backendConfig';
import { useBoundStore } from '../../../data/store';
import { type DbTask, dbUpdateTask } from '../../../Task/db';
import { isOpenTaskStatus, TaskStatus } from '../../../Task/TaskStatus';

export function TaskForm({
  task,
  tripTimeZone,
  canConfigureReminder,
  reminderOnly = false,
  onFormSuccess,
  onFormCancel,
}: {
  task: DbTask;
  tripTimeZone: string;
  canConfigureReminder: boolean;
  reminderOnly?: boolean;
  onFormSuccess: () => void;
  onFormCancel: () => void;
}) {
  const idTitle = useId();
  const idDescription = useId();
  const idStatus = useId();
  const idReminder = useId();
  const publishToast = useBoundStore((state) => state.publishToast);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Compare against the task at open, even if a collaborator edits it meanwhile.
  const [original] = useState(() => ({
    ...task,
    description: task.description ?? '',
    dueAt: task.dueAt ?? null,
    dueAtDateTime:
      task.dueAt == null
        ? undefined
        : Temporal.Instant.fromEpochMilliseconds(task.dueAt)
            .toZonedDateTimeISO(tripTimeZone)
            .toPlainDateTime(),
    reminderLeadMinutes: task.reminderLeadMinutes ?? null,
  }));
  const [status, setStatus] = useState(String(original.status));
  const [dueAtDateTime, setDueAtDateTime] = useState(original.dueAtDateTime);
  const [reminderLeadMinutes, setReminderLeadMinutes] = useState(
    original.reminderLeadMinutes,
  );

  const handleDueAtChange = useCallback(
    (value: Temporal.PlainDate | Temporal.PlainDateTime | undefined) => {
      setDueAtDateTime(
        value instanceof Temporal.PlainDate
          ? value.toPlainDateTime({ hour: 0, minute: 0 })
          : value,
      );
    },
    [],
  );

  const dueAt = useMemo(() => {
    if (!dueAtDateTime) return null;
    // Keep the original instant if the local date and time were left alone.
    if (original.dueAt != null && original.dueAtDateTime?.equals(dueAtDateTime))
      return original.dueAt;
    return dueAtDateTime.toZonedDateTime(tripTimeZone).epochMilliseconds;
  }, [dueAtDateTime, original, tripTimeZone]);

  const statusNumber = Number(status);
  const showReminder =
    canConfigureReminder && dueAt !== null && isOpenTaskStatus(statusNumber);
  const reminderChanged =
    reminderLeadMinutes !== original.reminderLeadMinutes &&
    (showReminder || reminderLeadMinutes === null);
  const handleReminderChange = useCallback((value: string) => {
    setReminderLeadMinutes(value === 'off' ? null : Number(value));
  }, []);

  const handleSubmit = useCallback(
    async (event: React.SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (isSubmitting) return;
      const changes: Partial<DbTask> = {};
      if (!reminderOnly) {
        const formData = new FormData(event.currentTarget);
        const title = String(formData.get('title') ?? '').trim();
        const description = String(formData.get('description') ?? '').trim();
        if (!title) {
          setErrorMessage('Title is required');
          return;
        }
        if (title !== original.title.trim()) changes.title = title;
        if (description !== original.description.trim())
          changes.description = description;
        if (statusNumber !== original.status) {
          changes.status = statusNumber;
          changes.completedAt =
            statusNumber === TaskStatus.Done ? Date.now() : null;
        }
        if (dueAt !== original.dueAt) changes.dueAt = dueAt;
      }
      if (reminderChanged) changes.reminderLeadMinutes = reminderLeadMinutes;
      if (!Object.keys(changes).length) {
        onFormSuccess();
        return;
      }

      setErrorMessage('');
      setIsSubmitting(true);
      try {
        await dbUpdateTask({ id: original.id, ...changes });
        publishToast({
          root: {},
          title: {
            children: reminderOnly
              ? 'Task reminder updated'
              : `Task "${changes.title ?? original.title}" updated`,
          },
          close: {},
        });
        onFormSuccess();
      } catch (error) {
        console.error('Error saving task:', error);
        publishToast({
          root: {},
          title: {
            children: reminderOnly
              ? 'Could not save task reminder'
              : 'Error updating task',
          },
          close: {},
        });
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting,
      reminderOnly,
      reminderChanged,
      reminderLeadMinutes,
      original,
      publishToast,
      onFormSuccess,
      dueAt,
      statusNumber,
    ],
  );

  return (
    <form onSubmit={handleSubmit}>
      <Flex direction="column" gap="2">
        {!reminderOnly && (
          <>
            {errorMessage && (
              <Text color={dangerToken} size="2" role="alert">
                {errorMessage}
              </Text>
            )}
            <Text as="label" htmlFor={idTitle} size="2">
              Title
            </Text>
            <TextField.Root
              id={idTitle}
              name="title"
              defaultValue={original.title}
              required
            />
            <Text as="label" htmlFor={idDescription} size="2">
              Description
            </Text>
            <TextArea
              id={idDescription}
              name="description"
              defaultValue={original.description}
              rows={4}
            />
            <Text as="label" htmlFor={idStatus} size="2">
              Status
            </Text>
            <Select.Root name="status" value={status} onValueChange={setStatus}>
              <Select.Trigger id={idStatus} />
              <Select.Content>
                <Select.Item value={TaskStatus.Todo.toString()}>
                  To Do
                </Select.Item>
                <Select.Item value={TaskStatus.InProgress.toString()}>
                  In Progress
                </Select.Item>
                <Select.Item value={TaskStatus.Done.toString()}>
                  Done
                </Select.Item>
                <Select.Item value={TaskStatus.Cancelled.toString()}>
                  Cancelled
                </Select.Item>
              </Select.Content>
            </Select.Root>
            <Text as="label" size="2">
              Due Date <Text size="1">({tripTimeZone})</Text>
            </Text>
            <DateTimePicker
              name="dueAt"
              mode={DateTimePickerMode.DateTime}
              value={dueAtDateTime}
              onChange={handleDueAtChange}
              clearable
            />
          </>
        )}

        {showReminder && (
          <>
            <Text as="label" size="2" htmlFor={idReminder}>
              Inbox reminder
            </Text>
            <Select.Root
              name="reminderLeadMinutes"
              value={reminderLeadMinutes?.toString() ?? 'off'}
              onValueChange={handleReminderChange}
              disabled={isSubmitting || !canWrite}
            >
              <Select.Trigger id={idReminder} />
              <Select.Content>
                <Select.Item value="off">Off</Select.Item>
                <Select.Item value="0">At due time</Select.Item>
                <Select.Item value="60">1 hour before</Select.Item>
                <Select.Item value="1440">1 day before</Select.Item>
                <Select.Item value="10080">1 week before</Select.Item>
              </Select.Content>
            </Select.Root>
          </>
        )}
        <Flex gap="3" mt="5" justify="end">
          <Button
            type="button"
            variant="soft"
            color="gray"
            onClick={onFormCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            loading={isSubmitting}
            disabled={!canWrite || (reminderOnly && !reminderChanged)}
          >
            {reminderOnly ? 'Save reminder' : 'Update Task'}
          </Button>
        </Flex>
      </Flex>
    </form>
  );
}
