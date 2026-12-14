import {
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Spinner,
  Text,
} from '@radix-ui/themes';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { type RouteComponentProps, useLocation, useSearch } from 'wouter';
import { CommonDialogMaxWidth } from '../Dialog/ui';
import { postMutation } from '../data/apiClient';
import { useBoundStore } from '../data/store';
import { DocTitle } from '../Nav/DocTitle';
import { pageTitle } from '../Nav/pageMeta';
import { RouteAccount, RouteLogin, RouteTrips } from '../Routes/routes';
import s from './Auth.module.css';
import { BackendLogin } from './BackendLogin';
import { useAuthUser, useCurrentUser } from './hooks';

export default PageLogin;

export function PageLogin(_props: RouteComponentProps) {
  const { authUser, authUserLoading } = useAuthUser();
  const currentUser = useCurrentUser();
  const [, setLocation] = useLocation();
  const search = useSearch();
  const { resumeMcp, verificationToken } = useMemo(() => {
    const params = new URLSearchParams(search);
    return {
      resumeMcp: params.get('mcp') === '1',
      verificationToken: params.get('verify_token'),
    };
  }, [search]);

  useEffect(() => {
    if (authUser && currentUser && !authUserLoading && !verificationToken) {
      if (resumeMcp) {
        resumeMcpSignIn();
      } else {
        setLocation(RouteTrips.asRootRoute());
      }
    }
  }, [
    authUser,
    currentUser,
    authUserLoading,
    resumeMcp,
    setLocation,
    verificationToken,
  ]);

  return (
    <>
      <DocTitle title={pageTitle(RouteLogin.routePath)} />
      <Grid className={s.grid}>
        <Box maxWidth={CommonDialogMaxWidth} mx="2" px="2">
          {authUserLoading ? (
            <Spinner m="3" />
          ) : verificationToken ? (
            <ConfirmEmail
              token={verificationToken}
              signedIn={Boolean(authUser)}
            />
          ) : (
            <BackendLogin
              onSignedIn={resumeMcp ? resumeMcpSignIn : undefined}
            />
          )}
        </Box>
      </Grid>
    </>
  );
}

function ConfirmEmail({
  token,
  signedIn,
}: {
  token: string;
  signedIn: boolean;
}) {
  const [, setLocation] = useLocation();
  const refreshCurrentUser = useBoundStore((state) => state.refreshCurrentUser);
  const publishToast = useBoundStore((state) => state.publishToast);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const verifyEmail = useCallback(async () => {
    setIsVerifying(true);
    setErrorMessage('');
    try {
      await postMutation('/api/auth/confirm-email', { token });
      if (signedIn) await refreshCurrentUser();
      publishToast({
        root: {},
        title: { children: 'Email verified' },
        close: {},
      });
      setLocation(
        signedIn ? RouteAccount.asRootRoute() : RouteLogin.asRootRoute(),
        { replace: true },
      );
    } catch {
      setErrorMessage(
        'Could not verify your email. Request a new link from Account settings and try again.',
      );
    } finally {
      setIsVerifying(false);
    }
  }, [publishToast, refreshCurrentUser, setLocation, signedIn, token]);

  return (
    <Flex direction="column" align="start" gap="3">
      <Heading as="h1">Verify your email</Heading>
      <Button type="button" onClick={verifyEmail} loading={isVerifying}>
        Verify email
      </Button>
      {errorMessage && (
        <Text role="alert" size="2">
          {errorMessage}
        </Text>
      )}
    </Flex>
  );
}

function resumeMcpSignIn() {
  window.location.replace('/api/mcp/oauth/resume');
}
