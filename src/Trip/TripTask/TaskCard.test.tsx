import { Theme } from '@radix-ui/themes';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { beforeEach, expect, test, vi } from 'vitest';
import { putMutation } from '../../data/apiClient';
import { useBoundStore } from '../../data/store';
import { TaskStatus } from '../../Task/TaskStatus';
import { useTripTask } from '../store/hooks';
import type { TripSliceTask } from '../store/types';
import { TaskCard, TaskCardUseCase } from './TaskCard';

vi.mock('../../data/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/apiClient')>()),
  putMutation: vi.fn(),
}));

const task = {
  id: 'task-1',
  title: 'Book tickets',
  description: '',
  index: 1,
  createdAt: 1,
  lastUpdatedAt: 1,
  status: TaskStatus.Todo,
  dueAt: Date.parse('2026-12-20T10:00:00Z'),
  taskListId: 'list-1',
  tripId: 'trip-1',
  commentGroupId: undefined,
} satisfies TripSliceTask;

function StoredTaskCard({
  canEdit = true,
  useCase = TaskCardUseCase.TripTaskList,
}: {
  canEdit?: boolean;
  useCase?: ComponentProps<typeof TaskCard>['useCase'];
}) {
  const storedTask = useTripTask(task.id);
  if (!storedTask) return null;
  return (
    <TaskCard
      task={storedTask}
      tripTimeZone="UTC"
      useCase={useCase}
      userCanEditOrDelete={canEdit}
    />
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(putMutation).mockResolvedValue({});
  useBoundStore.setState({ task: { [task.id]: task } });
});

function openTaskMenu() {
  fireEvent.contextMenu(screen.getByText(task.title));
  return screen.getByRole('menuitem', { name: 'Change status' });
}

test.each(Object.values(TaskCardUseCase))(
  'changes status from the submenu and restores the due badge on reopening (%s)',
  async (useCase) => {
    render(<StoredTaskCard useCase={useCase} />, { wrapper: Theme });
    expect(screen.getByText('Due 20 Dec 2026 10:00')).toBeVisible();

    fireEvent.click(openTaskMenu());
    expect(screen.queryByRole('menuitem', { name: 'To Do' })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Done' }));
    });

    expect(putMutation).toHaveBeenCalledExactlyOnceWith('/api/tasks/task-1', {
      id: task.id,
      status: TaskStatus.Done,
      completedAt: expect.any(Number),
    });
    expect(screen.getByText('Done')).toBeVisible();
    expect(screen.queryByText(/^Done at /)).toBeNull();
    expect(screen.queryByText(/^Due /)).toBeNull();

    fireEvent.keyDown(openTaskMenu(), { key: 'ArrowRight' });
    expect(screen.queryByRole('menuitem', { name: 'Done' })).toBeNull();
    expect(screen.getByRole('menuitem', { name: 'To Do' })).toBeVisible();
    const inProgress = screen.getByRole('menuitem', { name: 'In Progress' });
    await act(async () => {
      fireEvent.keyDown(inProgress, { key: 'Enter' });
    });

    expect(putMutation).toHaveBeenLastCalledWith('/api/tasks/task-1', {
      id: task.id,
      status: TaskStatus.InProgress,
      completedAt: null,
    });
    expect(screen.getByText('Due 20 Dec 2026 10:00')).toBeVisible();
  },
);

test('disables status changes for viewers', () => {
  render(<StoredTaskCard canEdit={false} />, { wrapper: Theme });

  const changeStatus = openTaskMenu();
  expect(changeStatus).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(changeStatus);
  expect(screen.queryByRole('menuitem', { name: 'Done' })).toBeNull();
  expect(putMutation).not.toHaveBeenCalled();
});
