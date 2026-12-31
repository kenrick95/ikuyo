import {
  Badge,
  Button,
  Dialog,
  Flex,
  Heading,
  Skeleton,
  Text,
} from '@radix-ui/themes';
import { useCallback, useMemo } from 'react';
import { Attachments } from '../../../Attachment/Attachments';
import { CommentGroupWithForm } from '../../../Comment/CommentGroupWithForm';
import { COMMENT_GROUP_OBJECT_TYPE } from '../../../Comment/db';
import { useParseTextIntoNodes } from '../../../common/text/parseTextIntoNodes';
import type { DialogContentProps } from '../../../Dialog/DialogRoute';
import { useDeepBoundStore } from '../../../data/store';
import { formatReminderDate } from '../../../Inbox/formatReminderDate';
import {
  getStatusColor,
  getStatusLabel,
  isOpenTaskStatus,
} from '../../../Task/TaskStatus';
import {
  canConfigureTaskReminders,
  canModifyTripContent,
} from '../../permissions';
import { useTrip, useTripTaskList } from '../../store/hooks';
import type { TripSliceTask } from '../../store/types';
import s from './TaskDialog.module.css';
import { TaskDialogMode } from './TaskDialogMode';

export function TaskDialogContentView({
  data: task,
  setMode,
  dialogContentProps,
  setDialogClosable,
  DialogTitleSection,
  loading,
}: DialogContentProps<TripSliceTask>) {
  const taskList = useTripTaskList(task?.taskListId ?? '');
  const { trip } = useTrip(taskList?.tripId);
  const userCanEditOrDelete = canModifyTripContent(trip);

  const descriptions = useParseTextIntoNodes(task?.description);
  const currentUser = useDeepBoundStore((state) => state.currentUser);

  const dueAt = task?.dueAt;
  const timeZone = trip?.timeZone;
  const taskDueDateStr = useMemo(
    () =>
      dueAt != null && timeZone !== undefined
        ? formatReminderDate(dueAt, timeZone)
        : undefined,
    [dueAt, timeZone],
  );
  const canEditReminder =
    canConfigureTaskReminders(trip) &&
    dueAt != null &&
    isOpenTaskStatus(task?.status);
  const canEdit = userCanEditOrDelete || canEditReminder;

  const goToEditMode = useCallback(() => {
    setMode(TaskDialogMode.Edit);
  }, [setMode]);

  const goToDeleteMode = useCallback(() => {
    setMode(TaskDialogMode.Delete);
  }, [setMode]);
  const setDialogUnclosable = useCallback(() => {
    setDialogClosable(false);
  }, [setDialogClosable]);

  return (
    <Dialog.Content {...dialogContentProps} aria-describedby={undefined}>
      <DialogTitleSection
        title={<>Task: {task?.title ?? <Skeleton>Task Title</Skeleton>}</>}
      />
      <Flex
        gap="5"
        justify="between"
        direction={{ initial: 'column', md: 'row' }}
      >
        <Flex
          direction="column"
          gap="3"
          flexGrow="1"
          maxWidth={{ initial: '100%', md: '50%' }}
        >
          <Flex gap="3" mb="3" justify="start">
            <Button
              type="button"
              size="2"
              variant="soft"
              color="gray"
              onClick={goToEditMode}
              disabled={!canEdit}
            >
              {!userCanEditOrDelete && canEditReminder
                ? 'Edit reminder'
                : 'Edit'}
            </Button>
            <Button
              type="button"
              size="2"
              variant="soft"
              color="gray"
              onClick={userCanEditOrDelete ? goToDeleteMode : undefined}
              disabled={!userCanEditOrDelete}
            >
              Delete
            </Button>
          </Flex>

          <Heading as="h2" size="4">
            Title
          </Heading>
          <Text>{task?.title ?? <Skeleton>Task Title</Skeleton>}</Text>

          <Heading as="h2" size="4">
            Status
          </Heading>
          <div>
            {task ? (
              <Badge color={getStatusColor(task.status)}>
                {getStatusLabel(task.status)}
              </Badge>
            ) : (
              <Skeleton>To Do</Skeleton>
            )}
          </div>

          {taskDueDateStr && (
            <>
              <Heading as="h2" size="4">
                Due Date
              </Heading>
              <Text>{taskDueDateStr}</Text>
            </>
          )}

          {task?.description ? (
            <>
              <Heading as="h2" size="4">
                Description
              </Heading>
              <Text className={s.description}>{descriptions}</Text>
            </>
          ) : null}
          <Attachments
            user={currentUser}
            trip={trip}
            kind="tasks"
            id={task?.id}
          />
        </Flex>

        <Flex
          direction="column"
          gap="3"
          flexGrow="1"
          maxWidth={{ initial: '100%', md: '50%' }}
        >
          <Heading as="h2" size="4">
            Comments
          </Heading>

          <CommentGroupWithForm
            tripId={task?.tripId}
            objectId={task?.id}
            objectType={COMMENT_GROUP_OBJECT_TYPE.TASK}
            user={currentUser}
            onFormFocus={setDialogUnclosable}
            commentGroupId={task?.commentGroupId}
            isLoading={loading}
          />
        </Flex>
      </Flex>
    </Dialog.Content>
  );
}
