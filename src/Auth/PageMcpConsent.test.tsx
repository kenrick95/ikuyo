import { render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { ApiError, apiRequest } from '../data/apiClient';
import PageMcpConsent from './PageMcpConsent';

vi.mock('../data/apiClient', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../data/apiClient')>()),
  apiRequest: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(apiRequest).mockReset();
  window.history.replaceState(null, '', '/oauth/consent?flow=demo-flow');
});

it('renders the access requested and submits consent with native forms', async () => {
  vi.mocked(apiRequest).mockResolvedValue({
    clientName: 'Mock ChatGPT',
    handle: 'mock-traveller',
    scopes: ['mcp:use', 'mcp:itinerary'],
    authToken: 'pending-auth-token',
    csrfToken: 'pending-csrf-token',
  });

  render(<PageMcpConsent />);
  await screen.findByRole('heading', { name: 'Connect Ikuyo to Mock ChatGPT' });
  expect(screen.getByText('mock-traveller')).toBeInTheDocument();
  expect(screen.getByText(/read and change trips/)).toBeInTheDocument();
  expect(apiRequest).toHaveBeenCalledWith(
    '/api/mcp/oauth/consent?flow=demo-flow',
    expect.objectContaining({ signal: expect.any(AbortSignal) }),
  );

  const approve = screen.getByRole<HTMLFormElement>('form', {
    name: 'Allow access',
  });
  expect(approve).toHaveAttribute('method', 'post');
  expect(approve).toHaveAttribute('action', '/api/mcp/oauth/authorize');
  expect(Object.fromEntries(new FormData(approve))).toEqual({
    _token: 'pending-csrf-token',
    auth_token: 'pending-auth-token',
    flow: 'demo-flow',
  });
  const deny = screen.getByRole<HTMLFormElement>('form', {
    name: 'Deny access',
  });
  expect(new FormData(deny).get('_method')).toBe('DELETE');
  expect(
    within(deny).getByRole('button', { name: 'Deny access' }),
  ).toBeEnabled();
});

it('shows how to restart after an expired request', async () => {
  vi.mocked(apiRequest).mockRejectedValue(new ApiError('Expired', 403));

  render(<PageMcpConsent />);
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Start a new connection from your app.',
  );
  expect(screen.queryByRole('form')).not.toBeInTheDocument();
});
