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

test.each(['/', '/landing'])(
  'shows the landing page to signed-out visitors at %s',
  async (path) => {
    window.history.replaceState(null, '', path);
    render(<App />);

    const getStarted = await screen.findByRole('link', { name: 'Get Started' });
    expect(window.location.pathname).toBe(path);

    fireEvent.click(getStarted);
    expect(await screen.findByLabelText('Email')).toBeInTheDocument();
    expect(window.location.pathname).toBe('/login');
  },
);

test('redirects signed-out visitors to login from the trips page', async () => {
  window.history.replaceState(null, '', '/trip');
  render(<App />);

  expect(await screen.findByLabelText('Email')).toBeInTheDocument();
  expect(window.location.pathname).toBe('/login');
});
