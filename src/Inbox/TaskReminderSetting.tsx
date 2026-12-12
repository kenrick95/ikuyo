import { Button, Flex, Heading, Spinner, Text } from '@radix-ui/themes';
import { type FormEvent, useEffect, useId, useState } from 'react';
import { canWrite } from '../data/backendConfig';
import { getTaskReminder, reminderPath, saveTaskReminder } from './api';
import { formatReminderDate } from './formatReminderDate';
import s from './Inbox.module.css';

export function TaskReminderSetting({
  taskId,
  dueAt,
  timeZone,
}: {
  taskId: string;
  dueAt: number;
  timeZone: string;
}) {
  const [saved, setSaved] =
    useState<Awaited<ReturnType<typeof getTaskReminder>>>();
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const selectId = useId();
  const statusId = useId();

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry starts a new request.
  useEffect(() => {
    let active = true;
    getTaskReminder(taskId)
      .then((reminder) => {
        if (!active) return;
        setSaved(reminder);
        setChoice(reminder.leadMinutes?.toString() ?? '');
      })
      .catch(() => {
        if (active) setError('Could not load the reminder.');
      });
    return () => {
      active = false;
    };
  }, [taskId, attempt]);

  const savedChoice = saved?.leadMinutes?.toString() ?? '';
  const changed = choice !== savedChoice;
  const status =
    choice === ''
      ? 'This setting only affects your Inbox.'
      : saved?.dismissed && !changed
        ? 'You dismissed this reminder.'
        : `Inbox reminder at ${formatReminderDate(dueAt - Number(choice) * 60_000, timeZone)}.`;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || saving || !canWrite) return;
    setSaving(true);
    setError('');
    try {
      setSaved(
        await saveTaskReminder(taskId, choice === '' ? null : Number(choice)),
      );
    } catch {
      setError('Could not save the reminder. Try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Flex direction="column" gap="2">
      <Heading as="h2" size="4">
        <label htmlFor={saved ? selectId : undefined}>Inbox reminder</label>
      </Heading>
      {saved ? (
        <form method="post" action={reminderPath(taskId)} onSubmit={save}>
          <Flex direction="column" gap="2" align="start">
            <Flex gap="2" align="center" wrap="wrap">
              <select
                className={s.reminderSelect}
                id={selectId}
                name="leadMinutes"
                aria-describedby={statusId}
                value={choice}
                onChange={(event) => {
                  setChoice(event.target.value);
                  setError('');
                }}
                disabled={saving || !canWrite}
              >
                <option value="">Off</option>
                <option value="0">At due time</option>
                <option value="60">1 hour before</option>
                <option value="1440">1 day before</option>
                <option value="10080">1 week before</option>
              </select>
              <Button
                type="submit"
                variant="soft"
                size="2"
                disabled={!changed || !canWrite}
                loading={saving}
              >
                Save reminder
              </Button>
            </Flex>
            <Text color="gray" size="2" id={statusId} role="status">
              {status}
            </Text>
          </Flex>
        </form>
      ) : error ? (
        <Button
          type="button"
          size="2"
          variant="soft"
          onClick={() => {
            setError('');
            setAttempt((value) => value + 1);
          }}
          style={{ alignSelf: 'start' }}
        >
          Retry
        </Button>
      ) : (
        <Spinner size="2" aria-label="Loading reminder" />
      )}
      {error && (
        <Text color="red" size="2" role="alert">
          {error}
        </Text>
      )}
    </Flex>
  );
}
