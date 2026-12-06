import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { TripPerson } from '../../Trip/people/types';
import { RoomPlanSummary } from './RoomPlanSummary';

test('shows only the occupants sleeping in a room on the selected night', async () => {
  const user = userEvent.setup();
  const people: TripPerson[] = ['Maya', 'Sam'].map((name) => ({
    id: name.toLowerCase(),
    name,
    userId: null,
    handle: null,
    hasAccount: false,
    accountType: null,
    isParticipant: false,
    accessRole: null,
  }));
  render(
    <Theme>
      <RoomPlanSummary
        people={people}
        dates={{
          checkIn: Temporal.PlainDate.from('2026-06-12'),
          checkOut: Temporal.PlainDate.from('2026-06-15'),
        }}
        rooms={[
          {
            id: 'loft',
            capacity: 1,
            assignments: [
              {
                id: 'first',
                personId: 'maya',
                checkIn: '2026-06-12',
                checkOut: '2026-06-14',
              },
              {
                id: 'second',
                personId: 'sam',
                checkIn: '2026-06-14',
                checkOut: '2026-06-15',
              },
            ],
          },
        ]}
      />
    </Theme>,
  );

  expect(screen.getByText('Maya')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Room 1' })).toBeInTheDocument();
  expect(screen.getByText('Sam')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Filter by night'), {
    target: { value: '2026-06-14' },
  });
  expect(screen.queryByText('Maya')).not.toBeInTheDocument();
  expect(screen.getByText('Sam')).toBeInTheDocument();
  expect(screen.getByText('1 / 1 guests')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Show all nights' }));
  expect(screen.getByText('Maya')).toBeInTheDocument();
});
