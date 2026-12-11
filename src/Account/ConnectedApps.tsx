import { Button, Flex, Heading, Link, Spinner, Text } from '@radix-ui/themes';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { apiRequest, mutate } from '../data/apiClient';
import { CHATGPT_PLUGIN_URL } from '../Nav/externalLinks';
import styles from './ConnectedApps.module.css';

type ConnectedApp = {
  id: string;
  name: string;
  scopes: string[];
};

const endpoint = '/api/users/me/mcp-connections';

export function ConnectedApps() {
  const title = useId();
  const dialogTitle = useId();
  const dialogDescription = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [apps, setApps] = useState<ConnectedApp[]>();
  const [loadError, setLoadError] = useState(false);
  const loadRequest = useRef<AbortController>(null);
  const [selected, setSelected] = useState<ConnectedApp>();
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState('');
  const [status, setStatus] = useState('');

  const loadApps = useCallback(() => {
    loadRequest.current?.abort();
    const controller = new AbortController();
    loadRequest.current = controller;
    setLoadError(false);
    apiRequest<{ data: ConnectedApp[] }>(endpoint, {
      signal: controller.signal,
    })
      .then(({ data }) => {
        if (!controller.signal.aborted) setApps(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
  }, []);

  useEffect(() => {
    loadApps();
    return () => loadRequest.current?.abort();
  }, [loadApps]);

  useEffect(() => {
    if (selected && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, [selected]);

  async function revoke(app: ConnectedApp) {
    setRevoking(true);
    setRevokeError('');
    setStatus('');
    try {
      await mutate(`${endpoint}/${encodeURIComponent(app.id)}`, {
        method: 'DELETE',
      });
      dialog.current?.close();
      setApps((previous) => previous?.filter(({ id }) => id !== app.id));
      setStatus(`Access revoked for ${app.name}.`);
      heading.current?.focus();
    } catch {
      setRevokeError('Could not revoke access. Try again.');
    } finally {
      setRevoking(false);
    }
  }

  return (
    <Flex asChild direction="column" gap="3" mt="6">
      <section aria-labelledby={title}>
        <Heading as="h2" id={title} ref={heading} tabIndex={-1}>
          Connected apps
        </Heading>
        <Flex direction="column" align="start" gap="1">
          <Link href={CHATGPT_PLUGIN_URL} size="2">
            Use Ikuyo in ChatGPT
          </Link>
          <Text as="p" size="2" color="gray">
            Plan trips, update your itinerary, and track shared expenses from
            ChatGPT.
          </Text>
        </Flex>
        {loadError ? (
          <Flex align="center" gap="2" wrap="wrap">
            <Text role="alert" size="2">
              Could not load your connected apps.
            </Text>
            <Button type="button" variant="soft" onClick={loadApps}>
              Try again
            </Button>
          </Flex>
        ) : apps === undefined ? (
          <Spinner aria-label="Loading connected apps" />
        ) : apps.length === 0 ? (
          <Text as="p" size="2" color="gray">
            You have no connected apps.
          </Text>
        ) : (
          <ul className={styles.list}>
            {apps.map((app) => (
              <li className={styles.row} key={app.id}>
                <Flex direction="column" gap="1">
                  <Text weight="medium">{app.name}</Text>
                  <Text size="2" color="gray">
                    {app.scopes.includes('mcp:itinerary')
                      ? 'Account handle, trip management, and account preferences'
                      : 'Account handle'}
                  </Text>
                </Flex>
                <Button
                  type="button"
                  color="red"
                  variant="soft"
                  aria-label={`Revoke access for ${app.name}`}
                  onClick={() => setSelected(app)}
                >
                  Revoke access
                </Button>
              </li>
            ))}
          </ul>
        )}
        {status && (
          <Text role="status" size="2">
            {status}
          </Text>
        )}
        <dialog
          className={styles.dialog}
          ref={dialog}
          aria-labelledby={dialogTitle}
          aria-describedby={dialogDescription}
          onCancel={(event) => {
            if (revoking) event.preventDefault();
          }}
          onClose={() => {
            setSelected(undefined);
            setRevokeError('');
          }}
        >
          {selected && (
            <Flex direction="column" gap="3">
              <Heading as="h1" size="5" id={dialogTitle}>
                Revoke access for {selected.name}?
              </Heading>
              <Text as="p" id={dialogDescription}>
                All connections from this app to your Ikuyo account will be
                disconnected. To use the app again, you’ll need to reconnect it.
              </Text>
              {revokeError && (
                <Text color="red" role="alert">
                  {revokeError}
                </Text>
              )}
              <Flex gap="3" justify="end" wrap="wrap" mt="2">
                <form method="dialog">
                  <Button
                    type="submit"
                    autoFocus
                    variant="soft"
                    color="gray"
                    disabled={revoking}
                  >
                    Cancel
                  </Button>
                </form>
                <Button
                  type="button"
                  color="red"
                  loading={revoking}
                  disabled={revoking}
                  onClick={() => void revoke(selected)}
                >
                  Revoke access
                </Button>
              </Flex>
            </Flex>
          )}
        </dialog>
      </section>
    </Flex>
  );
}
