import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import type { TripSliceTrip } from '../Trip/store/types';
import type { DbUser } from '../User/db';
import { TripUserRole } from '../User/TripUserRole';
import { Attachments } from './Attachments';

const trip = {
  id: 'trip',
  isCurrentUserTripMember: true,
  currentUserRole: TripUserRole.Editor,
} as TripSliceTrip;
const user = { id: 'me', emailAddressVerified: true } as DbUser;
const record = {
  id: 'file-id',
  name: 'Ticket.pdf',
  createdAt: 1798453200000,
  canDelete: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('keeps upload details contextual and shows a compact file menu', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
    .mockResolvedValueOnce(Response.json({ id: record.id }))
    .mockResolvedValueOnce(Response.json([record]));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(
    <Theme>
      <Attachments trip={trip} user={user} kind="activities" id="id" />
    </Theme>,
  );
  const trigger = await screen.findByText('Attach file');
  expect(screen.queryByText('Attachments')).toBeNull();
  expect(screen.queryByText(/Up to 5 MiB/)).toBeNull();
  fireEvent.click(trigger);
  expect(
    await screen.findByText('PDF, JPEG or PNG · Up to 5 MiB'),
  ).toBeVisible();
  expect(screen.queryByText(/verified owners|admins can/i)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Choose files' }));
  const file = new File(['data'], record.name, { type: 'application/pdf' });
  const input = container.querySelector('input');
  if (!input) throw new Error('Missing file input');
  fireEvent.change(input, {
    target: { files: [file] },
  });
  await screen.findByRole('button', { name: 'Download Ticket.pdf' });
  const [url, init] = fetch.mock.calls[2];
  expect(url).toBe('/api/trips/trip/attachments/activities/id');
  expect(init.method).toBe('POST');
  expect(init.headers.get('Content-Type')).toBeNull();
  expect(init.headers.get('X-CSRF-TOKEN')).toBe('csrf');
  expect(init.body.get('file').name).toBe(record.name);
  fireEvent.keyDown(screen.getByLabelText('Actions for Ticket.pdf'), {
    key: 'Enter',
  });
  await screen.findByText('Copy file ID');
  expect(screen.getByText('Delete file')).toBeVisible();
  expect(screen.queryByText('Report by email')).toBeNull();
  expect(screen.queryByText(/KiB|MiB/)).toBeNull();
  expect(screen.getByText('Attachments')).toBeVisible();
});

test('hides files from viewers, unverified members and public visitors', () => {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  render(
    <Theme>
      <Attachments
        trip={{ ...trip, currentUserRole: TripUserRole.Viewer }}
        user={user}
        kind="tasks"
        id="t"
      />
      <Attachments
        trip={trip}
        user={{ ...user, emailAddressVerified: false }}
        kind="tasks"
        id="t"
      />
      <Attachments
        trip={{ ...trip, isCurrentUserTripMember: false }}
        user={user}
        kind="tasks"
        id="t"
      />
    </Theme>,
  );
  expect(screen.queryByText('Attachments')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

test('shows files under their saved comments with one request and no subheading', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json([{ ...record, parentId: 'c' }]));
  vi.stubGlobal('fetch', fetch);
  render(
    <Theme>
      <section aria-label="First comment">
        <Attachments
          trip={trip}
          user={user}
          kind="comments"
          id="c"
          authorId="other"
        />
      </section>
      <section aria-label="Second comment">
        <Attachments
          trip={trip}
          user={user}
          kind="comments"
          id="d"
          authorId="me"
        />
      </section>
    </Theme>,
  );
  const download = await screen.findByRole('button', {
    name: 'Download Ticket.pdf',
  });
  expect(screen.getByLabelText('First comment')).toContainElement(download);
  expect(screen.getByLabelText('Second comment')).toContainElement(
    screen.getByLabelText('Attach file to comment'),
  );
  expect(screen.queryByText('Files')).toBeNull();
  expect(screen.queryByText('Attachments')).toBeNull();
  expect(screen.queryByText('No attachments')).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
  const url = new URL(fetch.mock.calls[0][0], location.origin);
  expect(url.pathname).toBe('/api/trips/trip/attachments/comments');
  expect(url.searchParams.getAll('ids[]')).toEqual(['c', 'd']);
});

test('renders no empty attachment section for archived items', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  const { container } = render(
    <Attachments
      trip={{ ...trip, archivedAt: 1 }}
      user={user}
      kind="activities"
      id="a"
    />,
  );
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
  expect(container).toBeEmptyDOMElement();
});
