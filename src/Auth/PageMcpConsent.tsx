import {
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Spinner,
  Text,
} from '@radix-ui/themes';
import { useEffect, useState } from 'react';
import { useSearch } from 'wouter';
import { CommonDialogMaxWidth } from '../Dialog/ui';
import { ApiError, apiRequest } from '../data/apiClient';
import { DocTitle } from '../Nav/DocTitle';
import styles from './Auth.module.css';

type Consent = {
  clientName: string;
  handle: string;
  scopes: string[];
  authToken: string;
  csrfToken: string;
};

const authorizeUrl = '/api/mcp/oauth/authorize';

export default function PageMcpConsent() {
  const flow = new URLSearchParams(useSearch()).get('flow');

  return (
    <Grid className={styles.grid}>
      <DocTitle title="Connect Ikuyo" />
      <Box asChild maxWidth={CommonDialogMaxWidth} mx="2" px="2">
        <main>
          {flow ? (
            <ConsentRequest key={flow} flow={flow} />
          ) : (
            <ConsentError message="Start a new connection from your app." />
          )}
        </main>
      </Box>
    </Grid>
  );
}

function ConsentRequest({ flow }: { flow: string }) {
  const [consent, setConsent] = useState<Consent>();
  const [error, setError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ flow });
    apiRequest<Consent>(`/api/mcp/oauth/consent?${query}`, {
      signal: controller.signal,
    })
      .then(setConsent)
      .catch((failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          failure instanceof ApiError &&
            [401, 403, 404].includes(failure.status)
            ? 'This request expired or was already used. Start a new connection from your app.'
            : 'Could not load the connection request. Reload the page to try again.',
        );
      });
    return () => controller.abort();
  }, [flow]);

  if (error) return <ConsentError message={error} />;
  if (!consent) {
    return <Spinner aria-label="Loading connection request" />;
  }

  return (
    <Flex direction="column" gap="3">
      <Heading as="h1" size="6">
        Connect Ikuyo to {consent.clientName}
      </Heading>
      <Text as="p">
        {consent.clientName} can read the handle for your Ikuyo account,{' '}
        <strong>{consent.handle}</strong>.
      </Text>
      {consent.scopes.includes('mcp:itinerary') && (
        <Text as="p">
          It can also read and change trips you can access, including sharing,
          expenses, comments, and tasks. It can change your account preferences.
        </Text>
      )}
      <Flex gap="3" mt="2" wrap="wrap">
        {[true, false].map((approve) => {
          const label = approve ? 'Allow access' : 'Deny access';
          return (
            <form
              key={label}
              aria-label={label}
              action={authorizeUrl}
              method="post"
              onSubmit={(event) => {
                if (submitting) event.preventDefault();
                else setSubmitting(true);
              }}
            >
              <input type="hidden" name="_token" value={consent.csrfToken} />
              <input
                type="hidden"
                name="auth_token"
                value={consent.authToken}
              />
              <input type="hidden" name="flow" value={flow} />
              {!approve && (
                <input type="hidden" name="_method" value="DELETE" />
              )}
              <Button
                type="submit"
                variant={approve ? 'solid' : 'soft'}
                size="4"
                disabled={submitting}
              >
                {label}
              </Button>
            </form>
          );
        })}
      </Flex>
    </Flex>
  );
}

function ConsentError({ message }: { message: string }) {
  return (
    <Flex direction="column" gap="3" role="alert">
      <Heading as="h1" size="6">
        Connection unavailable
      </Heading>
      <Text as="p">{message}</Text>
    </Flex>
  );
}
