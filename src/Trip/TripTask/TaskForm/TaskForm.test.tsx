import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { dbUpdateTask } from '../../../Task/db';
import { TaskStatus } from '../../../Task/TaskStatus';
import { TaskForm } from './TaskForm';

vi.mock('../../../data/store', () => {
  const state = { publishToast: vi.fn() };
  return {
    useBoundStore: (selector: (value: typeof state) => unknown) =>
      selector(state),
  };
});
vi.mock('../../../Task/db', () => ({ dbUpdateTask: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});

const task = {
  id: 'task-1',
  title: 'Book tickets',
  description: '',
  index: 1,
  createdAt: 1,
  lastUpdatedAt: 1,
  status: TaskStatus.Todo,
  dueAt: Date.parse('2026-12-20T10:00:00Z'),
  reminderLeadMinutes: 60,
};
const props = {
  task,
  tripTimeZone: 'UTC',
  canConfigureReminder: true,
  onFormCancel: vi.fn(),
  onFormSuccess: vi.fn(),
};

async function chooseReminder(option: string) {
  const user = userEvent.setup();
  const picker = screen.getByRole('combobox', { name: 'Inbox reminder' });
  expect(picker.textContent).toContain('1 hour before');
  await user.click(picker);
  await user.click(screen.getByRole('option', { name: option }));
}

test.each([false, true])(
  'saves only changed fields in one task update (also edits title: %s)',
  async (editTitle) => {
    const { rerender } = render(<TaskForm {...props} />, { wrapper: Theme });
    await chooseReminder('1 day before');
    rerender(
      <TaskForm
        {...props}
        task={{
          ...task,
          dueAt: task.dueAt + 3600000,
          description: 'A collaborator edited this',
          status: TaskStatus.InProgress,
        }}
      />,
    );
    if (editTitle) {
      fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
        target: { value: 'Book train tickets' },
      });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Update Task' }));
    await waitFor(() => expect(props.onFormSuccess).toHaveBeenCalledOnce());
    expect(dbUpdateTask).toHaveBeenCalledExactlyOnceWith({
      id: task.id,
      ...(editTitle && { title: 'Book train tickets' }),
      reminderLeadMinutes: 1440,
    });
  },
);

test('keeps the explicit Off selection when clearing the due date', async () => {
  render(<TaskForm {...props} />, { wrapper: Theme });
  await chooseReminder('Off');
  fireEvent.click(screen.getByRole('button', { name: 'Clear date' }));
  expect(screen.queryByRole('combobox', { name: 'Inbox reminder' })).toBeNull();
  expect(dbUpdateTask).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Update Task' }));
  await waitFor(() =>
    expect(dbUpdateTask).toHaveBeenCalledExactlyOnceWith({
      id: task.id,
      dueAt: null,
      reminderLeadMinutes: null,
    }),
  );
});

test('viewers can save a due-time reminder without editing the shared task', async () => {
  render(<TaskForm {...props} reminderOnly />, { wrapper: Theme });
  expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
  await chooseReminder('At due time');
  fireEvent.click(screen.getByRole('button', { name: 'Save reminder' }));
  await waitFor(() =>
    expect(dbUpdateTask).toHaveBeenCalledExactlyOnceWith({
      id: task.id,
      reminderLeadMinutes: 0,
    }),
  );
});

test('shared edits omit an untouched personal reminder', async () => {
  render(<TaskForm {...props} />, { wrapper: Theme });
  fireEvent.change(screen.getByRole('textbox', { name: 'Title' }), {
    target: { value: 'Reserve seats' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Update Task' }));
  await waitFor(() =>
    expect(dbUpdateTask).toHaveBeenCalledExactlyOnceWith({
      id: task.id,
      title: 'Reserve seats',
    }),
  );
});
