import { Flex, Text, Link as ThemedLink } from '@radix-ui/themes';
import { memo } from 'react';
import { Link } from 'wouter';
import {
  RouteTrip,
  RouteTripTaskList,
  RouteTripTaskListTask,
} from '../Routes/routes';
import type { TaskReminderEntry } from './api';
import { formatReminderDate } from './formatReminderDate';
import s from './Inbox.module.css';

export const ReminderDetails = memo(function ReminderDetails({
  item,
  onOpen,
}: {
  item: TaskReminderEntry;
  onOpen?: () => void;
}) {
  const taskPath =
    RouteTrip.asRouteTarget(encodeURIComponent(item.tripId)) +
    RouteTripTaskList.asRouteTarget() +
    RouteTripTaskListTask.asRouteTarget(encodeURIComponent(item.taskId));

  return (
    <Flex direction="column" align="start" gap="1" className={s.entryText}>
      <ThemedLink asChild weight="medium" underline="always">
        <Link to={`~${taskPath}`} onClick={onOpen}>
          {item.taskTitle}
        </Link>
      </ThemedLink>
      <Text size="2" color="gray">
        {item.tripTitle}
      </Text>
      <Text size="2" color="gray">
        Due{' '}
        <time dateTime={new Date(item.dueAt).toISOString()}>
          {formatReminderDate(item.dueAt, item.timeZone)}
        </time>
      </Text>
    </Flex>
  );
});
