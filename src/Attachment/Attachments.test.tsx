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
  size: 2345,
  canDelete: true,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('posts a multipart upload, lists it, and offers a report without including the name', async () => {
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
  await screen.findByText('Attach file');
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
  const report = await screen.findByText('Report by email');
  expect(report.closest('a')?.href).toBe(
    'mailto:contact@kenrick95.org?subject=Ikuyo%20attachment%20report%20file-id',
  );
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

test('comment files load on demand, and only the author can add files', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json([]));
  vi.stubGlobal('fetch', fetch);
  render(
    <Theme>
      <Attachments
        trip={trip}
        user={user}
        kind="comments"
        id="c"
        authorId="other"
      />
    </Theme>,
  );
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Files'));
  await waitFor(() => expect(screen.getByText('No attachments')).toBeTruthy());
  expect(screen.queryByText('Attach file')).toBeNull();
  expect(fetch.mock.calls[0][0]).toBe('/api/trips/trip/attachments/comments/c');
});
