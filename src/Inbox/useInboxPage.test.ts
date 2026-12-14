import { act, renderHook, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { type ActiveReminder, getInbox, type InboxPage } from './api';
import { refreshInboxPages, useInboxPage } from './useInboxPage';

vi.mock('../data/store', () => {
  const state = { publishToast: vi.fn() };
  return {
    useBoundStore: (selector: (value: typeof state) => unknown) =>
      selector(state),
  };
});
vi.mock('./api', () => ({ getInbox: vi.fn() }));

function reminder(taskId: string): ActiveReminder {
  return {
    type: 'task_due',
    taskId,
    taskTitle: taskId,
    tripId: 'trip-1',
    tripTitle: 'Trip',
    timeZone: 'UTC',
    dueAt: 0,
    leadMinutes: 60,
    dismissalId: null,
  };
}

test('a paginated refresh keeps a dismissal made between page responses', async () => {
  const first = reminder('first');
  const second = reminder('second');
  const firstPage = { items: [first], nextCursor: 'second-page' };
  const secondPage = { items: [second], nextCursor: null };
  const secondResponse = Promise.withResolvers<InboxPage>();
  vi.mocked(getInbox)
    .mockResolvedValueOnce(firstPage)
    .mockResolvedValueOnce(secondPage)
    .mockResolvedValueOnce(firstPage)
    .mockReturnValueOnce(secondResponse.promise);

  const { result } = renderHook(() => useInboxPage('active', 1));
  await waitFor(() => expect(result.current.page).toEqual(firstPage));
  await act(() => result.current.load('second-page'));
  expect(result.current.page?.items).toEqual([first, second]);

  act(refreshInboxPages);
  await waitFor(() => expect(getInbox).toHaveBeenCalledTimes(4));
  act(() => result.current.remove(first));
  await act(async () => secondResponse.resolve(secondPage));

  expect(result.current.page).toEqual({ items: [second], nextCursor: null });
});
