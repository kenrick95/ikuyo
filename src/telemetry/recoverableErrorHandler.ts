import type { RootOptions } from 'react-dom/client';

type RecoverableErrorHandler = NonNullable<RootOptions['onRecoverableError']>;

export function createRecoverableErrorHandler(
  reportError: RecoverableErrorHandler,
): RecoverableErrorHandler {
  return (error, errorInfo) => {
    // React 19.3 reports these expected Chromium view-transition cancellations.
    // https://github.com/react/react/issues/37669
    if (
      errorInfo.componentStack === null &&
      typeof error === 'object' &&
      error !== null &&
      'name' in error &&
      error.name === 'InvalidStateError' &&
      'message' in error &&
      (error.message ===
        'Transition was aborted because of invalid state. Document hidden' ||
        error.message ===
          'Transition was aborted because of invalid state. Viewport size changed')
    ) {
      return;
    }

    reportError(error, errorInfo);
  };
}
