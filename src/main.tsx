import './polyfills/temporal';
import './index.css';
import {
  browserTracingIntegration,
  reactErrorHandler,
  init as sentryInit,
} from '@sentry/react';
// import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { createRecoverableErrorHandler } from './telemetry/recoverableErrorHandler';

if (process.env.SENTRY_DSN && process.env.SENTRY_ENABLED) {
  console.log('Sentry is enabled, initializing...');
  const SENTRY_RELEASE = process.env.SENTRY_RELEASE || undefined;
  sentryInit({
    dsn: process.env.SENTRY_DSN,
    // Preserve the user-data opt-in from v10's sendDefaultPii: true.
    dataCollection: { userInfo: true },
    allowUrls: ['https://ikuyo.kenrick95.org'],
    release: SENTRY_RELEASE,
    ...(process.env.SENTRY_TRACES_SAMPLE_RATE > 0 && {
      integrations: [browserTracingIntegration()],
      tracesSampleRate: process.env.SENTRY_TRACES_SAMPLE_RATE,
      tracePropagationTargets: [/^\/api(?:\/|$)/],
    }),
  });
}

/** Delete all service worker generated from previous build tooling... It was kind of unnecessarily complicated since fetching data still need internet connection, maybe we don't need it for now... */
async function unregisterServiceWorker() {
  if ('serviceWorker' in navigator) {
    if (navigator.serviceWorker.getRegistrations) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        console.log('Unregistering service worker for:', reg.scope);
        await reg.unregister();
      }
    } else {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        console.log('Unregistering service worker');
        await registration.unregister();
      }
    }
  }
}
setTimeout(() => {
  unregisterServiceWorker().catch((error) => {
    console.error('Failed to unregister service worker:', error);
  });
}, 1000);

const createRootConfig: Parameters<typeof createRoot>[1] = process.env
  .SENTRY_ENABLED
  ? ({
      // Callback called when an error is thrown and not caught by an ErrorBoundary.
      onUncaughtError: reactErrorHandler((error, errorInfo) => {
        console.warn('Uncaught error', error, errorInfo.componentStack);
      }),
      // Callback called when React catches an error in an ErrorBoundary.
      onCaughtError: reactErrorHandler(),
      // Callback called when React automatically recovers from errors.
      onRecoverableError: createRecoverableErrorHandler(reactErrorHandler()),
    } satisfies Parameters<typeof createRoot>[1])
  : {};

const root = createRoot(
  document.getElementById('root') as HTMLDivElement,
  createRootConfig,
);

root.render(
  // <StrictMode>
  <App />,
  // </StrictMode>,
);
