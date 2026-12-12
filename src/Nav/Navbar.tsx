import { ArchiveIcon } from '@radix-ui/react-icons';
import { Box, Button, Container, Flex, Heading } from '@radix-ui/themes';
import clsx from 'clsx';
import type React from 'react';
import { Link } from 'wouter';
import { useCurrentUser } from '../Auth/hooks';
import imgUrl from '../logo/ikuyo.svg';
import { RouteTransition } from '../Routes/RouteTransition';
import { RouteInbox, RouteTrips } from '../Routes/routes';
import s from './Navbar.module.css';

export function Navbar({
  leftItems,
  rightItems,
  wrapLastLeftItem = false,
  showInbox = true,
}: {
  leftItems: Array<React.ReactElement>;
  rightItems: Array<React.ReactElement>;
  wrapLastLeftItem?: boolean;
  showInbox?: boolean;
}) {
  const user = useCurrentUser();
  const showInboxLink = showInbox && !!user;

  return (
    <RouteTransition name="navbar" default="vt-chrome">
      <Container
        className={s.container}
        data-wrap-last-left-item={wrapLastLeftItem || undefined}
      >
        <Flex gap="3" align="stretch" className={s.flexContainer}>
          <Box className={s.logoBox}>
            <Heading asChild as="h1" size="6">
              <Link to={RouteTrips.asRootRoute()}>
                <img src={imgUrl} className={s.logo} alt="Logo" />
                <span className={s.logoText}>
                  Ikuyo<span className={s.logoTextExclamation}>!</span>
                </span>
              </Link>
            </Heading>
          </Box>
          {leftItems.map((item, index) => {
            return (
              <Box
                key={item.key}
                className={clsx(
                  s.boxLeft,
                  index === leftItems.length - 1 ? s.boxLeftLast : '',
                )}
              >
                {item}
              </Box>
            );
          })}
          {(showInboxLink || rightItems.length > 0) && (
            <Flex
              gap={{ initial: '1', xs: '3' }}
              align="center"
              className={s.boxRight}
            >
              {showInboxLink && (
                <Button
                  asChild
                  variant="ghost"
                  color="gray"
                  className={s.inboxLink}
                >
                  <Link to={RouteInbox.asRootRoute()} aria-label="Inbox">
                    <ArchiveIcon aria-hidden="true" width="18" height="18" />
                    <span className={s.inboxLabel}>Inbox</span>
                  </Link>
                </Button>
              )}
              {rightItems}
            </Flex>
          )}
        </Flex>
      </Container>
    </RouteTransition>
  );
}
