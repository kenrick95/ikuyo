import { Theme } from '@radix-ui/themes';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { Route } from 'wouter';
import { deleteMutation, get, postMutation } from '../data/apiClient';
import PageAdmin from './PageAdmin';

vi.mock('../Auth/hooks', () => ({
  useCurrentUser: () => ({ id: 'admin', handle: 'Support', role: 'admin' }),
}));
vi.mock('../Auth/UserAvatarMenu', () => ({ UserAvatarMenu: () => null }));
vi.mock('../Nav/Navbar', () => ({ Navbar: () => null }));
vi.mock('../Nav/DocTitle', () => ({ DocTitle: () => null }));
vi.mock('../data/apiClient', () => ({
  get: vi.fn(),
  deleteMutation: vi.fn(),
  postMutation: vi.fn(),
}));

const owner = {
  id: 'owner',
  handle: 'Traveler',
  email: 'traveler@example.com',
  role: 'user',
  deletedAt: null,
};
const trip = {
  id: 'trip',
  title: 'Summer trip',
  archivedAt: null,
  deletedAt: null,
};
const page = { data: [], nextCursor: null, hasMore: false };
async function mount() {
  const result = render(
    <Theme>
      <Route path="/admin" nest>
        <PageAdmin />
      </Route>
    </Theme>,
  );
  await act(() => vi.dynamicImportSettled());
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/admin');
  vi.mocked(get).mockImplementation(async (path) => {
    if (path.startsWith('/api/admin/users?')) return [owner];
    if (path === '/api/admin/users/owner') return owner;
    if (path === '/api/admin/users/owner/trips')
      return { ...page, data: [trip] };
    if (path === '/api/admin/trips/trip') return trip;
    if (path === '/api/admin/trips/trip/content')
      return {
        ...page,
        data: [
          {
            entity: 'activities',
            id: 'activity',
            label: 'Museum visit',
            deletedAt: null,
          },
        ],
      };
    if (path.startsWith('/api/admin/audit-events'))
      return { ...page, nextCursor: 'next', hasMore: true };
    throw new Error(`Unexpected request: ${path}`);
  });
});

test('navigates separate user and trip pages, reloads a direct trip URL, and supports Back', async () => {
  window.history.replaceState(null, '', '/admin/users?search=Traveler');
  const first = await mount();
  fireEvent.click(await screen.findByRole('link', { name: /Traveler/ }));
  expect(location.pathname).toBe('/admin/users/owner');
  expect(new URLSearchParams(location.search).get('search')).toBe('Traveler');
  await act(() => vi.dynamicImportSettled());
  fireEvent.click(await screen.findByRole('link', { name: 'Summer trip' }));
  expect(location.pathname).toBe('/admin/trips/trip');
  await act(() => vi.dynamicImportSettled());
  await screen.findByText('Museum visit');
  expect(screen.getByRole('link', { name: '← User’s trips' })).toHaveAttribute(
    'href',
    '/admin/users/owner?search=Traveler',
  );
  expect(
    screen.queryByRole('region', { name: 'Find users' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('region', { name: 'User trips' }),
  ).not.toBeInTheDocument();
  first.unmount();
  await mount();
  await screen.findByText('Museum visit');
  fireEvent.click(screen.getByRole('link', { name: 'Trip activity' }));
  expect(location.pathname).toBe('/admin/trips/trip/activity');
  expect(new URLSearchParams(location.search).get('user')).toBe('owner');
  await act(() => vi.dynamicImportSettled());
  await screen.findByRole('button', { name: 'Load more activity' });
  act(() => window.history.back());
  await waitFor(() => expect(location.pathname).toBe('/admin/trips/trip'));
  await screen.findByText('Museum visit');
}, 15000);

test('preserves the account and search when opening a trip from an audit event', async () => {
  window.history.replaceState(
    null,
    '',
    '/admin/trips/trip/activity?search=Traveler&user=owner',
  );
  const original = vi.mocked(get).getMockImplementation();
  if (!original) throw new Error('Missing API mock');
  vi.mocked(get).mockImplementation((path) =>
    path.startsWith('/api/admin/audit-events')
      ? Promise.resolve({
          ...page,
          data: [
            {
              id: 42,
              actorHandle: 'Support',
              tripId: 'trip',
              targetId: 'trip',
              action: 'view',
              targetType: 'trip',
              details: { fields: [] },
              createdAt: 1,
            },
          ],
        })
      : original(path),
  );
  await mount();
  fireEvent.click(await screen.findByText('Record details'));
  fireEvent.click(screen.getByRole('link', { name: 'Trip trip' }));
  expect(location.pathname).toBe('/admin/trips/trip');
  expect(new URLSearchParams(location.search).get('search')).toBe('Traveler');
  expect(new URLSearchParams(location.search).get('user')).toBe('owner');
  await screen.findByText('Museum visit');
  expect(screen.getByRole('link', { name: '← User’s trips' })).toHaveAttribute(
    'href',
    '/admin/users/owner?search=Traveler',
  );
}, 15000);

test('discards pending trip pagination after navigating to all activity', async () => {
  window.history.replaceState(null, '', '/admin/trips/trip/activity');
  const original = vi.mocked(get).getMockImplementation();
  if (!original) throw new Error('Missing API mock');
  let finish!: (result: unknown) => void;
  vi.mocked(get).mockImplementation((path) => {
    if (path.includes('cursor='))
      return new Promise((resolve) => {
        finish = resolve;
      });
    return original(path);
  });
  await mount();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Load more activity' }),
  );
  fireEvent.click(screen.getByRole('link', { name: 'Show all activity' }));
  expect(location.pathname).toBe('/admin/activity');
  await screen.findByRole('button', { name: 'Load more activity' });
  await act(async () =>
    finish({
      ...page,
      data: [
        {
          id: 42,
          actorHandle: 'Stale actor',
          action: 'view',
          targetType: 'trip',
          details: { fields: [] },
          createdAt: 1,
        },
      ],
    }),
  );
  expect(screen.queryByText('Stale actor')).not.toBeInTheDocument();
  expect(get).not.toHaveBeenCalledWith('/api/admin/users?search=');
  expect(get).not.toHaveBeenCalledWith('/api/admin/trips/trip/content');
}, 15000);

test.each(['user', 'admin'])(
  'loads and restores a deleted %s directly without relying on search results',
  async (role) => {
    window.history.replaceState(null, '', '/admin/users/owner');
    const original = vi.mocked(get).getMockImplementation();
    if (!original) throw new Error('Missing API mock');
    let deletedAt: string | null = '2026-10-01';
    vi.mocked(postMutation).mockImplementationOnce(async () => {
      deletedAt = null;
      return { ok: true };
    });
    vi.mocked(get).mockImplementation((path) =>
      path === '/api/admin/users/owner'
        ? Promise.resolve({ ...owner, role, deletedAt })
        : original(path),
    );
    await mount();
    expect(await screen.findByText('[deleted]')).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'User trips' })).getByRole(
        'heading',
        { name: 'Traveler' },
      ),
    ).toBeVisible();
    expect(get).not.toHaveBeenCalledWith('/api/admin/users?search=');
    fireEvent.click(screen.getByRole('button', { name: 'Restore Traveler' }));
    await waitFor(() =>
      expect(screen.queryByText('[deleted]')).not.toBeInTheDocument(),
    );
    expect(postMutation).toHaveBeenCalledWith(
      '/api/admin/users/owner/restore',
      {},
    );
    if (role === 'admin') {
      expect(
        screen.queryByRole('button', { name: 'Actions for Traveler' }),
      ).not.toBeInTheDocument();
    } else {
      expect(
        screen.getByRole('button', { name: 'Actions for Traveler' }),
      ).toBeVisible();
    }
  },
  15000,
);

test('finds a file by ID and confirms a permanent takedown', async () => {
  window.history.replaceState(null, '', '/admin/files');
  const file = {
    id: 'reported',
    name: 'Booking.pdf',
    createdAt: 1000,
    tripId: 'trip',
    uploader: 'Traveler',
  };
  const confirm = vi
    .spyOn(window, 'confirm')
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  vi.mocked(get)
    .mockResolvedValueOnce(page)
    .mockResolvedValueOnce({ ...page, data: [file] })
    .mockResolvedValueOnce(page);
  await mount();
  fireEvent.change(await screen.findByLabelText('Attachment ID'), {
    target: { value: file.id },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Find file' }));
  const menu = await screen.findByLabelText('Actions for Booking.pdf');
  expect(screen.queryByText('Delete file')).toBeNull();
  expect(screen.queryByText(file.id)).toBeNull();
  fireEvent.keyDown(menu, { key: 'Enter' });
  const button = await screen.findByText('Delete file');
  expect(get).toHaveBeenCalledWith('/api/admin/attachments?id=reported');
  fireEvent.click(button);
  expect(deleteMutation).not.toHaveBeenCalled();
  fireEvent.keyDown(menu, { key: 'Enter' });
  fireEvent.click(await screen.findByText('Delete file'));
  await screen.findByText('No files found.');
  expect(deleteMutation).toHaveBeenCalledWith(
    '/api/admin/attachments/reported',
  );
  confirm.mockRestore();
});
