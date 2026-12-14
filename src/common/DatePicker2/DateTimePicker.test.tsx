import { Theme } from '@radix-ui/themes';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test, vi } from 'vitest';
import { DateTimePicker } from './DateTimePicker';
import { DateTimePickerMode } from './DateTimePickerMode';

test('date trigger exposes its visible value as part of its accessible name', () => {
  render(
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Date}
        value={Temporal.PlainDate.from('2026-11-16')}
        aria-label="Payment date"
        onChange={vi.fn()}
      />
    </Theme>,
  );
  expect(
    screen.getByRole('button', { name: 'Payment date: 16 November 2026' }),
  ).toHaveTextContent('16 November 2026');
});

test('the shared calendar exposes cells under semantic rows', async () => {
  const user = userEvent.setup();
  render(
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Date}
        value={Temporal.PlainDate.from('2026-11-16')}
        onChange={vi.fn()}
      />
    </Theme>,
  );
  await user.click(
    screen.getByRole('button', { name: 'Select date: 16 November 2026' }),
  );
  const calendar = screen.getByRole('grid');
  expect(within(calendar).getAllByRole('row')).toHaveLength(8);
  expect(within(calendar).getAllByRole('columnheader')).toHaveLength(7);
  for (const cell of within(calendar).getAllByRole('gridcell'))
    expect(cell.parentElement?.closest('[role="row"]')).not.toBeNull();
  expect(
    screen.getByRole('gridcell', { name: 'November 16, 2026' }),
  ).toHaveAttribute('aria-selected', 'true');
});

test('the shared calendar applies updated date bounds while open', async () => {
  const user = userEvent.setup();
  const value = Temporal.PlainDate.from('2026-11-16');
  const onChange = vi.fn();
  const picker = (limit: string) => (
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Date}
        value={value}
        max={Temporal.PlainDate.from(limit)}
        onChange={onChange}
      />
    </Theme>
  );
  const { rerender } = render(picker('2026-11-20'));
  await user.click(screen.getByRole('button', { name: /^Select date:/ }));
  const day = screen.getByRole('gridcell', { name: 'November 20, 2026' });
  expect(day).toBeEnabled();
  rerender(picker('2026-11-18'));
  expect(day).toBeDisabled();
});

test('an empty calendar opens within its allowed date range', async () => {
  const user = userEvent.setup();
  const min = Temporal.Now.plainDateISO().add({ months: 3 }).with({ day: 10 });
  render(
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Date}
        value={undefined}
        min={min}
        max={min.add({ days: 3 })}
        onChange={vi.fn()}
      />
    </Theme>,
  );

  await user.click(screen.getByRole('button', { name: /^Select date:/ }));
  expect(
    screen.getByRole('grid', { name: `Calendar for ${min.with({ day: 1 })}` }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous month' })).toBeDisabled();
});

test('time mode uses five-minute choices and discards cancelled changes', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Time}
        value={undefined}
        placeholder="Start of day"
        onChange={onChange}
      />
    </Theme>,
  );
  const trigger = screen.getByRole('button', {
    name: 'Select time: Start of day',
  });
  await user.click(trigger);
  expect(screen.queryByRole('grid')).not.toBeInTheDocument();
  expect(
    screen.queryByRole('option', { name: '43 minutes' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: "9 o'clock" }));
  await user.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onChange).not.toHaveBeenCalled();

  await user.click(trigger);
  expect(screen.getByRole('option', { name: "9 o'clock" })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await user.click(screen.getByRole('option', { name: "15 o'clock" }));
  await user.click(screen.getByRole('option', { name: '45 minutes' }));
  await user.click(screen.getByRole('button', { name: 'OK' }));
  expect(onChange).toHaveBeenCalledWith(Temporal.PlainTime.from('15:45'));
});

test('a prefilled time between increments stays selectable and has working arrow navigation', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  const picker = (value?: Temporal.PlainTime) => (
    <Theme>
      <DateTimePicker
        mode={DateTimePickerMode.Time}
        value={value}
        onChange={onChange}
      />
    </Theme>
  );
  const { rerender } = render(picker());
  await user.click(
    screen.getByRole('button', { name: 'Select time: Select time' }),
  );
  rerender(picker(Temporal.PlainTime.from('15:43')));

  const minute = screen.getByRole('option', { name: '43 minutes' });
  expect(minute).toHaveAttribute('aria-selected', 'true');
  await user.click(minute);
  await user.keyboard('{ArrowDown}');
  expect(screen.getByRole('option', { name: '45 minutes' })).toHaveFocus();
  await user.click(screen.getByRole('button', { name: 'OK' }));
  expect(onChange).toHaveBeenCalledWith(Temporal.PlainTime.from('15:43'));
});
