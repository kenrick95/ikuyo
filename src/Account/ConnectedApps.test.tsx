import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { apiRequest, mutate } from '../data/apiClient';
import { ConnectedApps } from './ConnectedApps';

vi.mock('../data/apiClient', () => ({ apiRequest: vi.fn(), mutate: vi.fn() }));

// jsdom models the open attribute but does not open or close native dialogs.
Object.defineProperties(HTMLDialogElement.prototype, {
  showModal: {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = true;
    },
  },
  close: {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    },
  },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(apiRequest).mockResolvedValue({
    data: [{ id: 'mock-app', name: 'ChatGPT', scopes: ['mcp:use'] }],
  });
});

it('shows identity-only connections and removes a revoked app', async () => {
  const user = userEvent.setup();
  render(<ConnectedApps />);
  expect(
    screen.getByRole('link', { name: 'Use Ikuyo in an AI agent' }),
  ).toHaveAttribute('href', '/landing#use-in-ai-agent');

  await user.click(
    await screen.findByRole('button', { name: 'Revoke access for ChatGPT' }),
  );
  const dialog = screen.getByRole('dialog', {
    name: 'Revoke access for ChatGPT?',
  });
  expect(dialog).toHaveTextContent('All connections from this app');
  expect(mutate).not.toHaveBeenCalled();
  await user.click(
    within(dialog).getByRole('button', { name: 'Revoke access' }),
  );

  expect(mutate).toHaveBeenCalledWith(
    '/api/users/me/mcp-connections/mock-app',
    {
      method: 'DELETE',
    },
  );
  expect(await screen.findByRole('status')).toHaveTextContent(
    'Access revoked for ChatGPT.',
  );
  expect(screen.getByText('You have no connected apps.')).toBeInTheDocument();
});

it('keeps the connection visible and lets the user retry if revocation fails', async () => {
  const user = userEvent.setup();
  vi.mocked(mutate).mockRejectedValueOnce(new Error('Request failed'));
  render(<ConnectedApps />);
  await user.click(
    await screen.findByRole('button', { name: 'Revoke access for ChatGPT' }),
  );
  const dialog = screen.getByRole('dialog');
  await user.click(
    within(dialog).getByRole('button', { name: 'Revoke access' }),
  );

  expect(await within(dialog).findByRole('alert')).toHaveTextContent(
    'Could not revoke access. Try again.',
  );
  expect(
    within(dialog).getByRole('button', { name: 'Revoke access' }),
  ).toBeEnabled();
  expect(screen.getByText('ChatGPT')).toBeInTheDocument();
});
