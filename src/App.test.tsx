import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import App from './App';
import { useBoundStore } from './data/store';

beforeEach(() => {
  useBoundStore.setState(useBoundStore.getInitialState(), true);
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.stubGlobal('fetch', async () =>
    Response.json({ user: null, registrationEnabled: false }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('shows the landing page to signed-out visitors at /', async () => {
  window.history.replaceState(null, '', '/');
  render(<App />);

  const getStarted = await screen.findByRole('link', { name: 'Get Started' });
  expect(window.location.pathname).toBe('/');

  fireEvent.click(getStarted);
  expect(await screen.findByLabelText('Email')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});

test.each([
  ['/landing', '/'],
  ['/landing/?ref=bookmark#section', '/?ref=bookmark#section'],
])('redirects the old landing URL %s to %s', async (oldUrl, target) => {
  window.history.replaceState(null, '', oldUrl);
  const historyLength = window.history.length;
  render(<App />);

  expect(
    await screen.findByRole('link', { name: 'Get Started' }),
  ).toBeInTheDocument();
  expect(window.location.href).toBe(new URL(target, window.origin).href);
  expect(window.history.length).toBe(historyLength);
});

test('redirects signed-out visitors to login from the trips page', async () => {
  window.history.replaceState(null, '', '/trip');
  render(<App />);

  expect(await screen.findByLabelText('Email')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});
