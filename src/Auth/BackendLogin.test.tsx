import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { BackendLogin } from './BackendLogin';

const mocks = vi.hoisted(() => ({
  registrationEnabled: false,
  passkeysSupported: false,
  signInWithPasskey: vi.fn(),
  mutate: vi.fn(),
  postMutation: vi.fn(),
  publishToast: vi.fn(),
  subscribeUser: vi.fn(),
  setLocation: vi.fn(),
}));
vi.mock('../data/store', () => ({
  useBoundStore: (selector: (state: typeof mocks) => unknown) =>
    selector(mocks),
}));
vi.mock('../data/apiClient', () => ({
  ApiError: class extends Error {},
  mutate: mocks.mutate,
  postMutation: mocks.postMutation,
}));
vi.mock('../data/backendConfig', () => ({ assertWritable: vi.fn() }));
vi.mock('wouter', () => ({ useLocation: () => ['/login', mocks.setLocation] }));
vi.mock('./GoogleLogin', () => ({ GoogleLogin: () => null }));
vi.mock('./passkeys', () => ({
  supportsPasskeys: () => mocks.passkeysSupported,
  signInWithPasskey: mocks.signInWithPasskey,
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.registrationEnabled = false;
  mocks.passkeysSupported = false;
  window.history.replaceState(null, '', '/login');
});

async function enterEmail() {
  fireEvent.change(screen.getByLabelText('Email'), {
    target: { value: 'person@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  await waitFor(() => expect(mocks.mutate).toHaveBeenCalled());
}

test('closed signup hides guest entry and does not offer signup for unknown emails', async () => {
  mocks.mutate.mockResolvedValue({ known: false, needsPasswordSetup: true });
  render(<BackendLogin />);
  expect(screen.getByRole('status')).toHaveTextContent(
    'New signups are currently disabled',
  );
  expect(
    screen.queryByRole('button', { name: 'Try as guest' }),
  ).not.toBeInTheDocument();
  await enterEmail();
  await waitFor(() => expect(mocks.publishToast).toHaveBeenCalled());
  expect(
    screen.queryByRole('button', { name: 'Create account' }),
  ).not.toBeInTheDocument();
  expect(mocks.postMutation).not.toHaveBeenCalled();
});

test('closed signup still lets existing accounts reach password login', async () => {
  mocks.mutate.mockResolvedValue({ known: true, needsPasswordSetup: false });
  render(<BackendLogin />);
  await enterEmail();
  expect(
    await screen.findByRole('button', { name: 'Log in' }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Try as guest' }),
  ).not.toBeInTheDocument();
});

test('open signup keeps guest entry and unknown-email signup available', async () => {
  mocks.registrationEnabled = true;
  mocks.mutate.mockResolvedValue({ known: false, needsPasswordSetup: true });
  render(<BackendLogin />);
  expect(
    screen.getByRole('button', { name: 'Try as guest' }),
  ).toBeInTheDocument();
  await enterEmail();
  expect(
    await screen.findByRole('button', { name: 'Create account' }),
  ).toBeInTheDocument();
});

test('hands OAuth sign-in back to the browser without refreshing the SPA session', async () => {
  mocks.mutate
    .mockResolvedValueOnce({ known: true, needsPasswordSetup: false })
    .mockResolvedValueOnce({});
  const onSignedIn = vi.fn();
  render(<BackendLogin onSignedIn={onSignedIn} />);

  await enterEmail();
  const password = await screen.findByLabelText('Password', { exact: true });
  fireEvent.change(password, { target: { value: 'mock-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }));

  await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
  expect(mocks.subscribeUser).not.toHaveBeenCalled();
  expect(mocks.setLocation).not.toHaveBeenCalled();
});

test('hides the passkey option when the browser does not support it', async () => {
  mocks.mutate.mockResolvedValue({ known: true, needsPasswordSetup: false });
  render(<BackendLogin />);
  await enterEmail();
  await screen.findByRole('button', { name: 'Log in' });
  expect(
    screen.queryByRole('button', { name: 'Sign in with a passkey' }),
  ).not.toBeInTheDocument();
});

test('keeps password login available if the browser cannot select a passkey', async () => {
  mocks.passkeysSupported = true;
  mocks.mutate.mockResolvedValue({ known: true, needsPasswordSetup: false });
  mocks.signInWithPasskey.mockRejectedValueOnce(
    new DOMException('', 'NotAllowedError'),
  );
  render(<BackendLogin />);
  await enterEmail();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign in with a passkey' }),
  );
  expect(await screen.findByRole('alert')).toHaveTextContent(
    /No passkey was selected/,
  );
  expect(screen.getByRole('button', { name: 'Log in' })).toBeEnabled();
});

test('resumes OAuth directly when a legacy user signs in with a passkey', async () => {
  mocks.passkeysSupported = true;
  mocks.mutate.mockResolvedValue({ known: true, needsPasswordSetup: true });
  mocks.signInWithPasskey.mockResolvedValueOnce(undefined);
  const onSignedIn = vi.fn();
  render(<BackendLogin onSignedIn={onSignedIn} />);
  await enterEmail();
  fireEvent.click(
    await screen.findByRole('button', { name: 'Sign in with a passkey' }),
  );

  await waitFor(() => expect(onSignedIn).toHaveBeenCalledOnce());
  expect(mocks.signInWithPasskey).toHaveBeenCalledWith(
    'person@example.com',
    expect.any(AbortSignal),
  );
  expect(mocks.mutate).toHaveBeenCalledTimes(1);
  expect(mocks.postMutation).not.toHaveBeenCalled();
});
