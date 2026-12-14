import { Box, Container, Flex, Heading } from '@radix-ui/themes';
import clsx from 'clsx';
import { memo, type ReactElement } from 'react';
import { Link } from 'wouter';
import { useBoundStore } from '../data/store';
import { InboxPreview } from '../Inbox/InboxPreview';
import imgUrl from '../logo/ikuyo.svg';
import { RouteTransition } from '../Routes/RouteTransition';
import { RouteTrips } from '../Routes/routes';
import s from './Navbar.module.css';

export const Navbar = memo(function Navbar({
  leftItems,
  rightItems,
  wrapLastLeftItem = false,
}: {
  leftItems: ReactElement[];
  rightItems: ReactElement[];
  wrapLastLeftItem?: boolean;
}) {
  const userId = useBoundStore((state) => state.currentUser?.id);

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
          {(userId || rightItems.length > 0) && (
            <Flex
              gap={{ initial: '1', xs: '3' }}
              align="center"
              className={s.boxRight}
            >
              {userId && <InboxPreview key={userId} />}
              {rightItems}
            </Flex>
          )}
        </Flex>
      </Container>
    </RouteTransition>
  );
});
