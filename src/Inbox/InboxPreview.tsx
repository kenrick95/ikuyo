import { BellIcon } from '@radix-ui/react-icons';
import {
  Button,
  Flex,
  Heading,
  Popover,
  Spinner,
  Text,
} from '@radix-ui/themes';
import { memo, useCallback, useId, useRef, useState } from 'react';
import { Link } from 'wouter';
import { RouteInbox } from '../Routes/routes';
import s from './Inbox.module.css';
import { ReminderDetails } from './ReminderDetails';
import { useInboxPage } from './useInboxPage';

export const InboxPreview = memo(function InboxPreview() {
  const [open, setOpen] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const closePreview = useCallback(() => setOpen(false), []);
  const focusTitle = useCallback((event: Event) => {
    event.preventDefault();
    title.current?.focus();
  }, []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        <Button
          type="button"
          variant="ghost"
          color="gray"
          aria-label="Inbox"
          className={s.previewTrigger}
        >
          <BellIcon width="18" height="18" aria-hidden="true" />
        </Button>
      </Popover.Trigger>
      <Popover.Content
        aria-labelledby={titleId}
        align="end"
        sideOffset={10}
        collisionPadding={8}
        className={s.preview}
        onOpenAutoFocus={focusTitle}
      >
        <Heading as="h2" size="4" id={titleId} ref={title} tabIndex={-1}>
          Inbox
        </Heading>
        {open && <PreviewList onOpen={closePreview} />}
        <Flex justify="end" pt="3" className={s.previewFooter}>
          <Button asChild size="2" variant="outline">
            <Link to={RouteInbox.asRootRoute()} onClick={closePreview}>
              View all
            </Link>
          </Button>
        </Flex>
      </Popover.Content>
    </Popover.Root>
  );
});

function PreviewList({ onOpen }: { onOpen: () => void }) {
  const { page, loading } = useInboxPage('active', 3);

  if (loading) return <Spinner m="3" aria-label="Loading reminders" />;
  if (!page) return null;
  if (!page.items.length)
    return (
      <Text as="p" size="2" color="gray" my="3">
        No active reminders
      </Text>
    );

  return (
    <ul className={s.previewEntries}>
      {page.items.map((item) => (
        <li className={s.previewEntry} key={item.taskId}>
          <ReminderDetails item={item} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}
