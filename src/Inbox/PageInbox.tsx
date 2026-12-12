import { ArchiveIcon } from '@radix-ui/react-icons';
import {
  Box,
  Button,
  Callout,
  Container,
  Flex,
  Heading,
  Spinner,
  Text,
} from '@radix-ui/themes';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useCurrentUser } from '../Auth/hooks';
import { UserAvatarMenu } from '../Auth/UserAvatarMenu';
import { canWrite } from '../data/backendConfig';
import { DocTitle } from '../Nav/DocTitle';
import { Navbar } from '../Nav/Navbar';
import { pageTitle } from '../Nav/pageMeta';
import {
  RouteInbox,
  RouteTrip,
  RouteTrips,
  RouteTripTaskList,
  RouteTripTaskListTask,
} from '../Routes/routes';
import { dismissTaskReminder, getInbox, type TaskReminderEntry } from './api';
import { formatReminderDate } from './formatReminderDate';
import s from './Inbox.module.css';

export default function PageInbox() {
  const user = useCurrentUser();

  if (!user) return null;

  return (
    <>
      <DocTitle title={pageTitle(RouteInbox.routePath)} />
      <Navbar
        leftItems={[]}
        rightItems={[<UserAvatarMenu key="user" user={user} />]}
        showInbox={false}
      />
      <Inbox key={user.id} />
    </>
  );
}

function Inbox() {
  const [items, setItems] = useState<TaskReminderEntry[]>();
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [dismissedMessage, setDismissedMessage] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: Retry starts a new request.
  useEffect(() => {
    let active = true;
    getInbox()
      .then(({ items }) => {
        if (active) setItems(items);
      })
      .catch(() => {
        if (active) setLoadError(true);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  return (
    <Container asChild size="2" px="3" py="5">
      <main>
        <Heading as="h1" size="7" mb="4" ref={heading} tabIndex={-1}>
          Inbox
        </Heading>
        {loadError ? (
          <Callout.Root color="red" role="alert">
            <Callout.Text>Could not load your Inbox.</Callout.Text>
            <Box>
              <Button
                type="button"
                size="2"
                variant="soft"
                onClick={() => {
                  setLoadError(false);
                  setAttempt((value) => value + 1);
                }}
              >
                Retry
              </Button>
            </Box>
          </Callout.Root>
        ) : !items ? (
          <Spinner aria-label="Loading Inbox" />
        ) : items.length === 0 ? (
          <Flex direction="column" gap="2" align="start" py="3">
            <ArchiveIcon aria-hidden="true" width="22" height="22" />
            <Heading as="h2" size="4">
              No reminders right now
            </Heading>
            <Text size="2" color="gray">
              Open a task with a due date to set a reminder.
            </Text>
            <Button asChild mt="2" variant="soft">
              <Link to={RouteTrips.asRootRoute()}>Go to trips</Link>
            </Button>
          </Flex>
        ) : (
          <ul className={s.entries}>
            {items.map((item) => (
              <ReminderRow
                key={item.taskId}
                item={item}
                onDismiss={() => {
                  setItems((entries) =>
                    entries?.filter((entry) => entry.taskId !== item.taskId),
                  );
                  setDismissedMessage(
                    `Dismissed reminder for ${item.taskTitle}.`,
                  );
                  heading.current?.focus();
                }}
              />
            ))}
          </ul>
        )}
        <Text size="2" color="gray" aria-live="polite">
          {dismissedMessage}
        </Text>
      </main>
    </Container>
  );
}

function ReminderRow({
  item,
  onDismiss,
}: {
  item: TaskReminderEntry;
  onDismiss: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const taskPath =
    RouteTrip.asRouteTarget(encodeURIComponent(item.tripId)) +
    RouteTripTaskList.asRouteTarget() +
    RouteTripTaskListTask.asRouteTarget(encodeURIComponent(item.taskId));

  async function dismiss() {
    setSaving(true);
    setError(false);
    try {
      await dismissTaskReminder(item);
      onDismiss();
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className={s.entry}>
      <Flex gap="3" justify="between" align="center" wrap="wrap">
        <Flex direction="column" gap="1" className={s.entryText}>
          <Text size="2" color="gray">
            {item.tripTitle}
          </Text>
          <Heading as="h2" size="4">
            <Link className={s.taskLink} to={taskPath}>
              {item.taskTitle}
            </Link>
          </Heading>
          <Text size="2" color="gray">
            Due{' '}
            <time dateTime={new Date(item.dueAt).toISOString()}>
              {formatReminderDate(item.dueAt, item.timeZone)}
            </time>
          </Text>
        </Flex>
        <Button
          size="2"
          type="button"
          variant="soft"
          color="gray"
          aria-label={`Dismiss reminder for ${item.taskTitle}`}
          onClick={dismiss}
          disabled={!canWrite}
          loading={saving}
        >
          Dismiss
        </Button>
      </Flex>
      {error && (
        <Text as="p" size="2" color="red" mt="2" role="alert">
          Could not dismiss the reminder. Try again.
        </Text>
      )}
    </li>
  );
}
