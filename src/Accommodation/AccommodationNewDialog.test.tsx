import { Theme } from '@radix-ui/themes';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useBoundStore } from '../data/store';
import type {
  TripSliceAccommodation,
  TripSliceTrip,
} from '../Trip/store/types';
import { TripSharingLevel } from '../Trip/tripSharingLevel';
import { TripUserRole } from '../User/TripUserRole';
import { AccommodationNewDialog } from './AccommodationNewDialog';
import { dbAddAccommodation } from './db';

// Keep the actual Zustand store, dialog, form, date pickers, and Radix Switch.
// Only replace WebGL and external requests.
vi.mock('./AccommodationDialog/AccommodationDialogMap', () => ({
  AccommodationMap: () => <div data-testid="accommodation-map" />,
}));
vi.mock('./AccommodationForm/AccommodationFormGeocoding', () => ({
  geocodingRequest: vi.fn(async () => [103.8, 1.3, 9]),
}));
vi.mock('./db', () => ({
  dbAddAccommodation: vi.fn(async () => ({ undo: vi.fn() })),
  dbUpdateAccommodation: vi.fn(),
}));

const timeZone = 'Asia/Singapore';
function timestamp(day: number, hour = 0) {
  return Temporal.ZonedDateTime.from({
    timeZone,
    year: 2026,
    month: 11,
    day,
    hour,
  }).epochMilliseconds;
}
const trip: TripSliceTrip = {
  id: 'trip',
  title: 'Singapore',
  timestampStart: timestamp(1),
  timestampEnd: timestamp(7),
  timeZone,
  region: 'SG',
  currency: 'SGD',
  originCurrency: 'SGD',
  originRegion: 'SG',
  originTimeZone: timeZone,
  sharingLevel: TripSharingLevel.Private,
  accommodationIds: [],
  activityIds: [],
  macroplanIds: [],
  tripUserIds: [],
  commentGroupIds: [],
  expenseIds: [],
  taskListIds: [],
  currentUserRole: TripUserRole.Owner,
  isCurrentUserTripMember: true,
};
const accommodation: TripSliceAccommodation = {
  id: 'hotel',
  tripId: trip.id,
  name: 'Existing hotel',
  address: '',
  timestampCheckIn: timestamp(1, 15),
  timestampCheckOut: timestamp(2, 11),
  timeZoneCheckIn: timeZone,
  timeZoneCheckOut: timeZone,
  phoneNumber: '',
  notes: '',
  locationLat: null,
  locationLng: null,
  locationZoom: null,
  createdAt: 0,
  lastUpdatedAt: 0,
  commentGroupId: undefined,
};

beforeEach(() => {
  useBoundStore.getState().clearSession();
  vi.clearAllMocks();
});
afterEach(() => {
  useBoundStore.getState().clearSession();
});

test.each([false, true])(
  'opens new accommodation with existing accommodations=%s and keeps the form usable',
  async (existing) => {
    const user = userEvent.setup();
    const selectedTrip = {
      ...trip,
      accommodationIds: existing ? ['hotel'] : [],
    };
    useBoundStore.setState({
      accommodation: existing ? { hotel: accommodation } : {},
    });
    render(
      <Theme>
        <AccommodationNewDialog trip={selectedTrip} />
      </Theme>,
    );

    expect(
      screen.getByRole('dialog', { name: 'New Accommodation' }),
    ).toBeInTheDocument();
    const checkIn = screen.getByRole('button', {
      name: /^Accommodation check in time:/,
    });
    expect(checkIn).toHaveTextContent(
      existing ? '3 November 2026' : '1 November 2026',
    );
    await user.type(
      screen.getByRole('textbox', { name: /Accommodation name/ }),
      'New hotel',
    );

    // Store updates also happen when the API refreshes the trip or a toast opens.
    act(() => useBoundStore.setState({ tripsLoading: false }));
    expect(
      screen.getByRole('textbox', { name: /Accommodation name/ }),
    ).toHaveValue('New hotel');
    const coordinates = screen.getByRole('switch', {
      name: 'Set location coordinates',
    });
    await user.click(coordinates);
    expect(coordinates).toBeChecked();
    expect(screen.getByTestId('accommodation-map')).toBeInTheDocument();
    await user.click(coordinates);
    expect(coordinates).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(dbAddAccommodation).toHaveBeenCalledOnce());
    expect(dbAddAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'New hotel',
        timestampCheckIn: timestamp(existing ? 3 : 1, 15),
        locationLat: null,
        locationLng: null,
      }),
      { tripId: trip.id },
    );
  },
);

test('opens a new accommodation prefilled from a timetable day', () => {
  render(
    <Theme>
      <AccommodationNewDialog trip={trip} prefillData={{ dayOfTrip: 4 }} />
    </Theme>,
  );
  expect(
    screen.getByRole('button', { name: /^Accommodation check in time:/ }),
  ).toHaveTextContent('4 November 2026');
});

test('assigns a guest for part of a stay and saves their local dates', async () => {
  const user = userEvent.setup();
  render(
    <Theme>
      <AccommodationNewDialog
        trip={{
          ...trip,
          people: [
            {
              id: 'maya',
              name: 'Maya',
              userId: null,
              handle: null,
              hasAccount: false,
              accountType: null,
              isParticipant: false,
              accessRole: null,
            },
          ],
        }}
      />
    </Theme>,
  );
  await user.type(
    screen.getByRole('textbox', { name: /Accommodation name/ }),
    'Cabin',
  );
  await user.click(screen.getByRole('button', { name: 'Add room' }));
  const roomName = screen.getByRole('textbox', { name: /Room name/ });
  expect(roomName).toHaveFocus();
  await user.type(roomName, 'Loft');
  await user.type(screen.getByRole('spinbutton', { name: /Capacity/ }), '1');
  await user.selectOptions(
    screen.getByRole('combobox', { name: 'Guest to add' }),
    'maya',
  );
  await user.click(screen.getByRole('button', { name: 'Add guest' }));
  expect(screen.getByText('Full stay')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Set guest dates' }));
  await user.click(screen.getByRole('button', { name: /^Maya check-in:/ }));
  expect(
    screen.getByRole('gridcell', { name: 'November 6, 2026' }),
  ).toBeDisabled();
  await user.click(screen.getByRole('gridcell', { name: 'November 3, 2026' }));
  await user.click(screen.getByRole('button', { name: 'OK' }));
  await user.click(screen.getByRole('button', { name: /^Maya checkout:/ }));
  await user.click(screen.getByRole('gridcell', { name: 'November 4, 2026' }));
  await user.click(screen.getByRole('button', { name: 'OK' }));
  await user.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(dbAddAccommodation).toHaveBeenCalledOnce());
  expect(dbAddAccommodation).toHaveBeenCalledWith(
    expect.objectContaining({
      roomPlan: [
        {
          id: expect.any(String),
          name: 'Loft',
          capacity: 1,
          assignments: [
            {
              id: expect.any(String),
              personId: 'maya',
              checkIn: '2026-11-03',
              checkOut: '2026-11-04',
            },
          ],
        },
      ],
    }),
    { tripId: trip.id },
  );
});

test.each([
  { slot: '2026-11-02T23:30:00+08:00', day: 3 },
  { slot: '2026-11-02T21:00:00+08:00', day: 2 },
])(
  'uses the destination and local day at timetable slot $slot',
  async ({ slot, day }) => {
    const user = userEvent.setup();
    const selectedTrip: TripSliceTrip = {
      ...trip,
      destinations: [
        {
          id: 'tokyo',
          name: 'Tokyo',
          region: 'JP',
          currency: 'JPY',
          timeZone: 'Asia/Tokyo',
          startsOn: '2026-11-02',
          startsAtTime: '18:00',
          startOffset: null,
          startsAtMs: Date.parse('2026-11-02T18:00:00+09:00'),
        },
      ],
    };
    render(
      <Theme>
        <AccommodationNewDialog
          trip={selectedTrip}
          prefillData={{
            dayOfTrip: 2,
            date: '2026-11-02',
            instant: Date.parse(slot),
          }}
        />
      </Theme>,
    );
    expect(
      screen.getByRole('button', { name: /^Accommodation check in time:/ }),
    ).toHaveTextContent(`${day} November 2026`);
    expect(
      screen.getByRole('combobox', { name: /^Check in time zone/ }),
    ).toHaveTextContent('Asia/Tokyo');
    await user.type(
      screen.getByRole('textbox', { name: /Accommodation name/ }),
      'Tokyo hotel',
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(dbAddAccommodation).toHaveBeenCalledOnce());
    expect(dbAddAccommodation).toHaveBeenCalledWith(
      expect.objectContaining({
        timestampCheckIn: Date.parse(`2026-11-0${day}T15:00:00+09:00`),
        timestampCheckOut: Date.parse(`2026-11-0${day + 1}T11:00:00+09:00`),
        timeZoneCheckIn: 'Asia/Tokyo',
        timeZoneCheckOut: 'Asia/Tokyo',
      }),
      { tripId: trip.id },
    );
  },
);
