import { Theme } from '@radix-ui/themes';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';
import { DestinationEditor } from './DestinationEditor';
import type { TripDestination } from './destinations';

const singapore = {
  region: 'SG',
  timeZone: 'Asia/Singapore',
  currency: 'SGD',
};

function ReorderEditor({
  initial,
  onChange,
}: {
  initial: TripDestination[];
  onChange: (value: TripDestination[]) => void;
}) {
  const [destinations, setDestinations] = useState(initial);
  return (
    <DestinationEditor
      first={{
        ...singapore,
        startDate: Temporal.PlainDate.from('2026-10-31'),
      }}
      endDate={Temporal.PlainDate.from('2026-11-02')}
      destinations={destinations}
      onChange={(value) => {
        onChange(value);
        setDestinations(value);
      }}
    />
  );
}

test('bounds destination dates in the destination time zone and checks the exact start', async () => {
  const user = userEvent.setup();
  const tripDate = Temporal.PlainDate.from('2026-12-15');
  const onChange = vi.fn();
  render(
    <Theme>
      <DestinationEditor
        first={{ ...singapore, startDate: tripDate }}
        endDate={tripDate}
        onChange={onChange}
        destinations={[
          {
            id: 'los-angeles',
            name: 'Los Angeles',
            region: 'US',
            timeZone: 'America/Los_Angeles',
            currency: 'USD',
            startsOn: '2026-12-14',
            startsAtTime: '08:00',
            startOffset: null,
            startsAtMs: Date.parse('2026-12-14T16:00:00Z'),
          },
        ]}
      />
    </Theme>,
  );

  await user.click(screen.getByRole('button', { name: 'Edit Los Angeles' }));
  const done = screen.getByRole('button', { name: 'Done' });
  expect(done).toBeDisabled();

  await user.click(
    screen.getByRole('button', { name: /^Destination start date:/ }),
  );
  const day = (date: number) =>
    screen.getByRole('gridcell', { name: `December ${date}, 2026` });
  expect(day(13)).toBeDisabled();
  expect(day(14)).toBeEnabled();
  expect(day(15)).toBeEnabled();
  expect(day(16)).toBeDisabled();
  await user.click(day(15));
  await user.click(screen.getByRole('button', { name: 'OK' }));

  expect(done).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Clear time' }));
  expect(
    screen.getByRole('button', {
      name: 'Destination start time: Start of day',
    }),
  ).toBeInTheDocument();
  await user.click(done);
  expect(onChange).toHaveBeenCalledWith([
    expect.objectContaining({
      startsOn: '2026-12-15',
      startsAtMs: Date.parse('2026-12-15T08:00:00Z'),
    }),
  ]);
});

test('moves a destination by swapping start instants and preserving the repeated-hour offset', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const taipei: TripDestination = {
    id: 'taipei',
    name: 'Taipei',
    region: 'TW',
    timeZone: 'Asia/Taipei',
    currency: 'TWD',
    startsOn: '2026-11-01',
    startsAtTime: '14:30',
    startOffset: null,
    startsAtMs: Date.parse('2026-11-01T06:30:00Z'),
  };
  const newYork: TripDestination = {
    id: 'new-york',
    name: 'New York',
    region: 'US',
    timeZone: 'America/New_York',
    currency: 'USD',
    startsOn: '2026-11-01',
    startsAtTime: '02:30',
    startOffset: null,
    startsAtMs: Date.parse('2026-11-01T07:30:00Z'),
  };
  render(
    <Theme>
      <ReorderEditor initial={[taipei, newYork]} onChange={onChange} />
    </Theme>,
  );

  const moveEarlier = screen.getByRole('button', {
    name: 'Move New York earlier',
  });
  expect(
    screen.getByRole('button', { name: 'Move Taipei earlier' }),
  ).toBeDisabled();
  moveEarlier.focus();
  await user.keyboard('{Enter}');

  expect(onChange).toHaveBeenCalledWith([
    { ...taipei, startsAtTime: '15:30', startsAtMs: newYork.startsAtMs },
    {
      ...newYork,
      startsAtTime: '01:30',
      startOffset: '-05:00',
      startsAtMs: taipei.startsAtMs,
    },
  ]);
  expect(moveEarlier).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Edit New York' })).toHaveFocus();
});
