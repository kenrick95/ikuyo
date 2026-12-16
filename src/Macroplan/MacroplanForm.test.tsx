import { Theme } from '@radix-ui/themes';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { ApiError } from '../data/apiClient';
import { dbAddMacroplan } from './db';
import { MacroplanForm } from './MacroplanForm';
import { MacroplanFormMode } from './MacroplanFormMode';

vi.mock('./db', () => ({ dbAddMacroplan: vi.fn() }));

test('keeps the day plan draft when the name is too long or the API rejects it', async () => {
  const date = Temporal.PlainDate.from('2026-12-16');
  const onFormSuccess = vi.fn();
  const notes = 'Take the train to the city center.';
  const limit = '🌏'.repeat(255);
  vi.mocked(dbAddMacroplan)
    .mockRejectedValueOnce(new ApiError('That trip is archived.', 422))
    .mockResolvedValueOnce({
      id: 'macroplan',
      transaction: { id: 'macroplan' },
      undo: vi.fn(),
    });

  render(
    <Theme>
      <MacroplanForm
        mode={MacroplanFormMode.New}
        tripId="trip"
        tripTimeZone="Asia/Singapore"
        tripStartDate={date}
        tripEndDate={date}
        macroplanName=""
        macroplanStartDate={date}
        macroplanEndDate={date}
        macroplanStartTimeZone={undefined}
        macroplanEndTimeZone={undefined}
        macroplanNotes={notes}
        onFormSuccess={onFormSuccess}
        onFormCancel={vi.fn()}
      />
    </Theme>,
  );

  const name = screen.getByRole('textbox', { name: 'Day plan name' });
  const save = screen.getByRole('button', { name: 'Save' });
  fireEvent.input(name, { target: { value: `${limit}!` } });
  fireEvent.click(save);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Put itinerary details in Notes.',
  );
  expect(name).toHaveValue(`${limit}!`);
  expect(dbAddMacroplan).not.toHaveBeenCalled();

  fireEvent.input(name, { target: { value: limit } });
  fireEvent.click(save);
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent(
      'That trip is archived.',
    ),
  );
  expect(name).toHaveValue(limit);
  expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(notes);
  expect(onFormSuccess).not.toHaveBeenCalled();

  fireEvent.click(save);
  await waitFor(() => expect(onFormSuccess).toHaveBeenCalledOnce());
});
