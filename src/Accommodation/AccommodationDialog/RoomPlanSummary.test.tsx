import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { TripPerson } from '../../Trip/people/types';
import { RoomPlanSummary } from './RoomPlanSummary';

test('shows the full room schedule with checkout excluded from occupied nights', () => {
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
  expect(screen.getByText('Sleeps 1')).toBeInTheDocument();
  const [firstGuest, secondGuest] = screen.getAllByRole('listitem');
  expect(within(firstGuest).getByText('Jun 12 – Jun 13')).toBeInTheDocument();
  expect(within(secondGuest).getByText('Jun 14')).toBeInTheDocument();
});
