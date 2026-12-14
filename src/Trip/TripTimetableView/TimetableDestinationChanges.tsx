import { Box, Flex, Popover, Text } from '@radix-ui/themes';
import { useCallback, useRef, useState } from 'react';
import type { DestinationChange } from '../destinations/destinationChanges';
import s from './TimetableDestinationChanges.module.css';

const responsiveTextSize = { initial: '1' as const };
export function TimetableDestinationChanges({
  changes,
  day,
}: {
  changes: DestinationChange[];
  day: number;
}) {
  const first = changes[0];
  const more = changes.length - 1;
  const shouldRestoreFocus = useRef(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  // Handle keyboard navigation for accessibility
  // Use onKeyDown for Enter to trigger popover
  // Use onKeyUp for Space to trigger popover
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        // To avoid scrolling for both keys
        e.preventDefault();
        if (e.key === 'Enter') {
          shouldRestoreFocus.current = true;
          setPopoverOpen(true);
        }
      }
    },
    [],
  );
  const handleKeyUp = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ') {
      e.preventDefault();
      shouldRestoreFocus.current = true;
      setPopoverOpen(true);
    }
  }, []);
  const handleClick = useCallback(() => {
    shouldRestoreFocus.current = true;
    setPopoverOpen(true);
  }, []);

  const handlePopoverInteractionOutside = useCallback(() => {
    setPopoverOpen(false);
  }, []);
  if (!first) return null;

  return (
    <Popover.Root
      open={popoverOpen}
      onOpenChange={(value) => {
        setPopoverOpen(value);
      }}
    >
      <Popover.Trigger>
        <Box
          p={{ initial: '1' }}
          as="div"
          role="button"
          tabIndex={0}
          className={s.destinationChanges}
          style={{ gridColumn: `d${day} / de${day}` }}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
        >
          <Text as="div" size={responsiveTextSize} weight="bold">
            {first.time} →{' '}
            <Text
              size={responsiveTextSize}
              weight="bold"
              className={s.destinationChangeName}
              // TODO: this doesn't ellipsis nicely
            >
              {first.name}
            </Text>{' '}
            {more > 0 ? <>{more}+</> : null}
          </Text>
        </Box>
      </Popover.Trigger>
      <Popover.Content
        size="1"
        onInteractOutside={handlePopoverInteractionOutside}
        aria-label="Destination changes"
        className={s.destinationChangePopover}
        maxWidth="min(22rem, 90vw)"
        maxHeight="min(18rem, var(--radix-popper-available-height, 80vh))"
      >
        <Flex direction="column" gap="1">
          {changes.map((change) => (
            <Text
              key={change.id}
              size="2"
              className={s.destinationChangeDetail}
            >
              {change.time} → {change.name}
            </Text>
          ))}
        </Flex>
      </Popover.Content>
    </Popover.Root>
  );
}
