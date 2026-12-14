import { ArchiveIcon } from '@radix-ui/react-icons';
import {
  Button,
  Container,
  Flex,
  Heading,
  Spinner,
  Tabs,
  Text,
} from '@radix-ui/themes';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useCurrentUser } from '../Auth/hooks';
import { UserAvatarMenu } from '../Auth/UserAvatarMenu';
import { canWrite } from '../data/backendConfig';
import { useBoundStore } from '../data/store';
import { DocTitle } from '../Nav/DocTitle';
import { Navbar } from '../Nav/Navbar';
import { pageTitle } from '../Nav/pageMeta';
import { RouteInbox, RouteTrips } from '../Routes/routes';
import {
  type ActiveReminder,
  dismissTaskReminder,
  type InboxView,
  type TaskReminderEntry,
  undoDismissal,
} from './api';
import { formatReminderDate } from './formatReminderDate';
import s from './Inbox.module.css';
import { ReminderDetails } from './ReminderDetails';
import { inboxEntryKey, refreshInboxPages, useInboxPage } from './useInboxPage';

export default function PageInbox() {
  const user = useCurrentUser();
  const navbarItems = useMemo(
    () => ({
      leftItems: [],
      rightItems: user ? [<UserAvatarMenu key="user" user={user} />] : [],
    }),
    [user],
  );
  if (!user) return null;

  return (
    <>
      <DocTitle title={pageTitle(RouteInbox.routePath)} />
      <Navbar {...navbarItems} />
      <Container asChild size="2" px="3" py="5">
        <main>
          <Heading as="h1" size="7" mb="3">
            Inbox
          </Heading>
          <Tabs.Root
            key={user.id}
            defaultValue="active"
            activationMode="manual"
          >
            <Tabs.List aria-label="Inbox views">
              <Tabs.Trigger value="active">Active</Tabs.Trigger>
              <Tabs.Trigger value="dismissed">Dismissed</Tabs.Trigger>
            </Tabs.List>
            <Tabs.Content value="active">
              <InboxList view="active" />
            </Tabs.Content>
            <Tabs.Content value="dismissed">
              <InboxList view="dismissed" />
            </Tabs.Content>
          </Tabs.Root>
        </main>
      </Container>
    </>
  );
}

function InboxList({ view }: { view: InboxView }) {
  const publishToast = useBoundStore((state) => state.publishToast);
  const { page, loading, load, remove } = useInboxPage(view, 20);
  const list = useRef<HTMLDivElement>(null);
  const { items, nextCursor } = page ?? {};

  const offerUndo = useCallback(
    (dismissalId: number, taskTitle: string, sessionEpoch: number) => {
      const isCurrentSession = () =>
        useBoundStore.getState().sessionEpoch === sessionEpoch;
      const undo = async () => {
        if (!isCurrentSession()) return;
        let restored: boolean;
        try {
          ({ restored } = await undoDismissal(dismissalId));
        } catch {
          if (isCurrentSession()) {
            publishToast({
              root: { duration: 15_000 },
              title: { children: 'Could not undo dismissal' },
              description: { children: taskTitle },
              action: {
                children: 'Retry',
                altText: `Retry undoing dismissal for ${taskTitle}`,
                onClick: undo,
              },
              close: {},
            });
          }
          return;
        }
        if (!isCurrentSession()) return;
        refreshInboxPages();
        publishToast({
          root: {},
          title: {
            children: restored
              ? 'Dismissal undone'
              : 'This reminder changed and could not be restored',
          },
          close: {},
        });
      };

      publishToast({
        root: { duration: 15_000 },
        title: { children: 'Reminder dismissed' },
        description: { children: taskTitle },
        action: {
          children: 'Undo',
          altText: `Undo dismissal for ${taskTitle}`,
          onClick: undo,
        },
        close: {},
      });
    },
    [publishToast],
  );

  const dismiss = useCallback(
    async (item: ActiveReminder) => {
      const { sessionEpoch } = useBoundStore.getState();
      let dismissalId: number | null;
      try {
        ({ dismissalId } = await dismissTaskReminder(item));
      } catch {
        if (useBoundStore.getState().sessionEpoch !== sessionEpoch) return;
        publishToast({
          root: {},
          title: { children: 'Could not dismiss reminder' },
          close: {},
        });
        return;
      }
      if (useBoundStore.getState().sessionEpoch !== sessionEpoch) return;
      if (list.current?.contains(document.activeElement)) {
        list.current.focus({ preventScroll: true });
      }
      if (dismissalId === null) {
        publishToast({
          root: {},
          title: { children: 'This reminder changed' },
          close: {},
        });
        refreshInboxPages();
        return;
      }

      remove(item);
      offerUndo(dismissalId, item.taskTitle, sessionEpoch);
    },
    [remove, offerUndo, publishToast],
  );

  const loadMore = useCallback(() => {
    if (nextCursor) void load(nextCursor);
  }, [nextCursor, load]);

  const rows = useMemo(
    () =>
      items?.map((item) => (
        <ReminderRow
          key={inboxEntryKey(item)}
          item={item}
          onDismiss={dismiss}
        />
      )),
    [items, dismiss],
  );

  return (
    <Flex ref={list} tabIndex={-1} direction="column" gap="3" pt="4">
      {loading && !page && <Spinner aria-label="Loading Inbox" />}
      {page && !items?.length && !nextCursor && !loading && (
        <EmptyInbox view={view} />
      )}
      {!!rows?.length && <ul className={s.entries}>{rows}</ul>}
      {nextCursor && (
        <Flex justify="start">
          <Button
            type="button"
            variant="outline"
            color="gray"
            onClick={loadMore}
            loading={loading}
          >
            Load more
          </Button>
        </Flex>
      )}
    </Flex>
  );
}

function EmptyInbox({ view }: { view: InboxView }) {
  return (
    <Flex direction="column" gap="2" align="start" py="2">
      <ArchiveIcon aria-hidden="true" width="22" height="22" />
      <Heading as="h2" size="4">
        {view === 'active'
          ? 'No reminders right now'
          : 'No dismissed reminders'}
      </Heading>
      {view === 'active' && (
        <Button asChild mt="2" variant="soft">
          <Link to={RouteTrips.asRootRoute()}>Go to trips</Link>
        </Button>
      )}
    </Flex>
  );
}

const ReminderRow = memo(function ReminderRow({
  item,
  onDismiss,
}: {
  item: TaskReminderEntry;
  onDismiss: (item: ActiveReminder) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);

  const dismiss = useCallback(async () => {
    if (item.dismissalId !== null) return;
    setSaving(true);
    try {
      await onDismiss(item);
    } finally {
      setSaving(false);
    }
  }, [item, onDismiss]);

  return (
    <li className={s.entry}>
      <Flex gap="3" justify="between" align="center" wrap="wrap">
        <ReminderDetails item={item} />
        {item.dismissalId === null ? (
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
        ) : item.dismissedAt !== null ? (
          <Text size="2" color="gray">
            Dismissed{' '}
            <time dateTime={new Date(item.dismissedAt).toISOString()}>
              {formatReminderDate(item.dismissedAt, item.timeZone)}
            </time>
          </Text>
        ) : null}
      </Flex>
    </li>
  );
});
