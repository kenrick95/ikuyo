import { useEffect } from 'react';
import { useLocation, useRoute } from 'wouter';
import { useBoundStore, useDeepBoundStore } from '../data/store';
import {
  RouteLegacyLanding,
  RouteLogin,
  UnauthenticatedRoutes,
} from '../Routes/routes';

export function useCurrentUser() {
  const currentUser = useDeepBoundStore((state) => state.currentUser);
  return currentUser;
}
export function useAuthUser() {
  const { authUser, authUserLoading, authUserError } = useDeepBoundStore(
    (state) => ({
      authUser: state.authUser,
      authUserLoading: state.authUserLoading,
      authUserError: state.authUserError,
    }),
  );
  return { authUser, authUserLoading, authUserError };
}
export function useSubscribeUser() {
  const subscribeUser = useBoundStore((state) => state.subscribeUser);
  useEffect(() => {
    subscribeUser();
  }, [subscribeUser]);
}
export function useRedirectUnauthenticatedRoutes() {
  const { authUser, authUserLoading } = useAuthUser();
  const [location, setLocation] = useLocation();
  const [isLegacyLanding] = useRoute(RouteLegacyLanding.routePath);

  useEffect(() => {
    if (!authUserLoading && !authUser && !isLegacyLanding) {
      if (
        UnauthenticatedRoutes.some((route) => {
          return `~${location}` === route.asRootRoute();
        })
      ) {
        // nothing
      } else if (
        location.startsWith('/trip/') &&
        !location.startsWith('/trip/new')
      ) {
        // nothing, some trips are public (except for the new trip page)
      } else {
        setLocation(RouteLogin.asRootRoute());
      }
    }
  }, [authUserLoading, location, authUser, isLegacyLanding, setLocation]);
}
