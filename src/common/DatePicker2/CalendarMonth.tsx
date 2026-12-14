import { ArrowLeftIcon, ArrowRightIcon } from '@radix-ui/react-icons';
import { Box, Button, Grid } from '@radix-ui/themes';
import clsx from 'clsx';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import s from './CalendarMonth.module.css';

function formatMonthYear(date: Temporal.PlainDate) {
  return date.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

function formatDate(date: Temporal.PlainDate) {
  return date.toLocaleString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface CalendarMonthProps {
  yearMonth: Temporal.PlainDate;
  focusedDate: Temporal.PlainDate;
  selectedDate?: Temporal.PlainDate;
  onSelectDay: (date: Temporal.PlainDate) => void;
  onFocusDay: (date: Temporal.PlainDate) => void;
  onHoverDay: (date: Temporal.PlainDate) => void;
  min?: Temporal.PlainDate;
  max?: Temporal.PlainDate;
  disabled?: boolean;
  className?: string;
  // A11Y: Phase 2 - Live announcements for month navigation
  onLiveAnnouncement?: (message: string) => void;
}
/**
 * UI only for showing one month calendar, with buttons to navigate prev/next month.
 */
export function CalendarMonth({
  yearMonth,
  focusedDate,
  selectedDate,
  onFocusDay,
  onSelectDay,
  onHoverDay,
  min,
  max,
  disabled,
  className,
  onLiveAnnouncement,
}: CalendarMonthProps) {
  const startOfMonth = useMemo(() => {
    return yearMonth.with({ day: 1 });
  }, [yearMonth]);
  const dayOfWeekArray = useMemo(() => {
    return Array.from({ length: 7 })
      .fill(0)
      .map((_, i) => {
        // "Mon"-"Sun" at calendar headers
        const dateTime = startOfMonth.add({
          days: i - startOfMonth.dayOfWeek + 1,
        });
        return {
          abbr: dateTime.toLocaleString('en-US', { weekday: 'short' }),
          full: dateTime.toLocaleString('en-US', { weekday: 'long' }),
        };
      });
  }, [startOfMonth]);
  const daysBeforeStartOfMonthArray = useMemo(() => {
    return Array.from({ length: startOfMonth.dayOfWeek - 1 }).map((_, i) => i);
  }, [startOfMonth.dayOfWeek]);
  const daysInMonthArray = useMemo(() => {
    return Array.from({ length: startOfMonth.daysInMonth ?? 0 }).map(
      (_, i) => i,
    );
  }, [startOfMonth.daysInMonth]);
  const weeks = useMemo(() => {
    const cells: { key: string; day: number | null }[] = [
      ...daysBeforeStartOfMonthArray.map((day) => ({
        key: `before-${day}`,
        day: null,
      })),
      ...daysInMonthArray.map((day) => ({
        key: startOfMonth.with({ day: day + 1 }).toString(),
        day,
      })),
    ];
    while (cells.length % 7)
      cells.push({ key: `after-${cells.length}`, day: null });
    const rows = [];
    for (let i = 0; i < cells.length; i += 7)
      rows.push({ key: cells[i].key, days: cells.slice(i, i + 7) });
    return rows;
  }, [daysBeforeStartOfMonthArray, daysInMonthArray, startOfMonth]);
  const gridRef = useRef<HTMLDivElement>(null);
  // When the calendar is opened, focus is moved to the selected date
  const [isDayButtonFocused, setIsDayButtonFocused] = useState(true);

  const focusDayButton = useCallback(
    (date: Temporal.PlainDate) => {
      console.log('focusDayButton', date.toString());
      setIsDayButtonFocused(true);
      onFocusDay(date);
    },
    [onFocusDay],
  );

  const handleFocus = useCallback(() => {
    setIsDayButtonFocused(true);
  }, []);

  const handleBlur = useCallback(() => {
    setIsDayButtonFocused(false);
  }, []);
  useLayoutEffect(() => {
    if (isDayButtonFocused) {
      const dayButton = gridRef.current?.querySelector(
        `button[data-date="${focusedDate.toString()}"]`,
      );
      if (dayButton) {
        (dayButton as HTMLButtonElement).focus();
      }
    }
  }, [focusedDate, isDayButtonFocused]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      let date: Temporal.PlainDate;

      switch (e.key) {
        // Reference: https://github.com/WickyNilliams/cally/blob/38e6a7bc7c53e29c427f5de028b8544e2bff9a9d/src/calendar-month/useCalendarMonth.ts#L74-L101
        // MIT License (c) WickyNilliams
        case 'ArrowRight':
          date = focusedDate.add({ days: 1 });
          break;
        case 'ArrowLeft':
          date = focusedDate.add({ days: -1 });
          break;
        case 'ArrowDown':
          date = focusedDate.add({ days: 7 });
          break;
        case 'ArrowUp':
          date = focusedDate.add({ days: -7 });
          break;
        case 'PageUp':
          date = focusedDate.add(e.shiftKey ? { years: -1 } : { months: -1 });
          break;
        case 'PageDown':
          date = focusedDate.add(e.shiftKey ? { years: 1 } : { months: 1 });
          break;
        case 'Home':
          // Move to the first day of the week (Monday: 1); dayOfWeek is 1-7 (Monday-Sunday)
          date = focusedDate.subtract({ days: focusedDate.dayOfWeek - 1 });
          break;
        case 'End':
          // Move to the last day of the week (Sunday: 7); dayOfWeek is 1-7 (Monday-Sunday)
          date = focusedDate.add({ days: 7 - focusedDate.dayOfWeek });
          break;
        case 'Enter':
        case ' ':
          // Space and Enter should select the focused date
          if (!isDateInRange(focusedDate, min, max)) {
            return;
          }
          onSelectDay(focusedDate);
          e.preventDefault();
          return;
        default:
          return;
      }

      focusDayButton(getDateInRange(date, min, max));
      e.preventDefault();
    },
    [focusedDate, focusDayButton, min, max, onSelectDay],
  );

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      const dateStr = target.getAttribute('data-date');
      if (dateStr) {
        const date = Temporal.PlainDate.from(dateStr);
        if (!isDateInRange(date, min, max)) {
          return;
        }
        focusDayButton(date);
        onSelectDay(date);
      }
    },
    [onSelectDay, focusDayButton, min, max],
  );

  const handleMouseOver = useCallback(
    (e: React.MouseEvent) => {
      const target = e.target as HTMLElement;
      const dateStr = target.getAttribute('data-date');
      if (dateStr) {
        const date = Temporal.PlainDate.from(dateStr);
        if (!isDateInRange(date, min, max)) {
          return;
        }
        onHoverDay(date);
      }
    },
    [onHoverDay, min, max],
  );

  const handlePreviousMonth = useCallback(() => {
    const prevMonth = getDateInRange(
      startOfMonth.add({ months: -1 }),
      min,
      max,
    );
    onFocusDay(prevMonth);
    onLiveAnnouncement?.(formatMonthYear(prevMonth));
  }, [startOfMonth, onFocusDay, min, max, onLiveAnnouncement]);

  const handleNextMonth = useCallback(() => {
    const nextMonth = getDateInRange(startOfMonth.add({ months: 1 }), min, max);
    onFocusDay(nextMonth);
    onLiveAnnouncement?.(formatMonthYear(nextMonth));
  }, [startOfMonth, onFocusDay, min, max, onLiveAnnouncement]);

  const isPrevMonthDisabled = useMemo(() => {
    if (!min) {
      return false;
    }
    const minStartofMonth = min.with({ day: 1 });
    // Temporal.PlainDate.compare: Returns -1 if date1 comes before date2, 0 if they are the same, and 1 if date1 comes after date2
    return Temporal.PlainDate.compare(startOfMonth, minStartofMonth) <= 0;
  }, [min, startOfMonth]);
  const isNextMonthDisabled = useMemo(() => {
    if (!max) {
      return false;
    }
    const maxStartofMonth = max.with({ day: 1 });
    return Temporal.PlainDate.compare(startOfMonth, maxStartofMonth) >= 0;
  }, [max, startOfMonth]);

  return (
    <Grid
      columns="repeat(7, 1fr)"
      rows={`repeat(${weeks.length + 2}, 35px)`}
      gap="1"
      ref={gridRef}
      className={clsx(s.calendarMonth, className)}
      role="grid"
      aria-label={`Calendar for ${startOfMonth}`}
    >
      <Box role="row" style={{ display: 'contents' }}>
        <Box role="gridcell" style={{ display: 'contents' }}>
          <Button
            variant="surface"
            color="gray"
            aria-label="Previous month"
            onClick={handlePreviousMonth}
            className={s.prevMonthButton}
            disabled={disabled || isPrevMonthDisabled}
          >
            <ArrowLeftIcon aria-hidden="true" />
          </Button>
        </Box>
        <Box
          role="gridcell"
          aria-colspan={5}
          gridColumnStart="2"
          gridColumnEnd="7"
          className={s.monthLabel}
        >
          {formatMonthYear(startOfMonth)}
        </Box>
        <Box role="gridcell" style={{ display: 'contents' }}>
          <Button
            variant="surface"
            color="gray"
            aria-label="Next month"
            onClick={handleNextMonth}
            className={s.nextMonthButton}
            disabled={disabled || isNextMonthDisabled}
          >
            <ArrowRightIcon aria-hidden="true" />
          </Button>
        </Box>
      </Box>
      <Box role="row" style={{ display: 'contents' }}>
        {dayOfWeekArray.map(({ abbr, full }) => (
          // biome-ignore lint/a11y/useSemanticElements: column headers belong to this ARIA grid, not an HTML table.
          <abbr
            role="columnheader"
            title={full}
            aria-label={full}
            key={abbr}
            className={s.dayOfWeekLabel}
          >
            {abbr}
          </abbr>
        ))}
      </Box>
      {weeks.map((week) => (
        <Box role="row" style={{ display: 'contents' }} key={week.key}>
          {week.days.map((cell) => {
            if (cell.day === null)
              return <Box role="gridcell" key={cell.key} />;
            const date = startOfMonth.with({ day: cell.day + 1 });
            const isFocused = date.equals(focusedDate);
            const isSelected = selectedDate ? date.equals(selectedDate) : false;
            const isDisabled = disabled || !isDateInRange(date, min, max);
            const isToday = date.equals(Temporal.Now.plainDateISO());
            return (
              // biome-ignore lint/a11y/useSemanticElements: grid cells retain native button keyboard activation.
              <button
                type="button"
                role="gridcell"
                disabled={isDisabled}
                key={cell.key}
                onKeyDown={handleKeyDown}
                onFocus={handleFocus}
                onBlur={handleBlur}
                onClick={handleClick}
                onMouseOver={handleMouseOver}
                tabIndex={isFocused ? 0 : -1}
                data-date={date.toString()}
                className={clsx(s.dayButton, {
                  [s.dayButtonSelected]: isSelected,
                })}
                aria-label={formatDate(date)}
                aria-selected={isSelected}
                aria-current={isToday ? 'date' : undefined}
              >
                {date.day}
              </button>
            );
          })}
        </Box>
      ))}
    </Grid>
  );
}

export function isDateInRange(
  date: Temporal.PlainDate,
  start?: Temporal.PlainDate,
  end?: Temporal.PlainDate,
) {
  if (start != null && end != null) {
    // date >= start && date <= end
    const isDateOnOrAfterStart = Temporal.PlainDate.compare(date, start) >= 0;
    const isDateOnOrBeforeEnd = Temporal.PlainDate.compare(date, end) <= 0;
    return isDateOnOrAfterStart && isDateOnOrBeforeEnd;
  } else if (start != null) {
    // date >= start
    const isDateOnOrAfterStart = Temporal.PlainDate.compare(date, start) >= 0;
    return isDateOnOrAfterStart;
  } else if (end != null) {
    // date <= end
    const isDateOnOrBeforeEnd = Temporal.PlainDate.compare(date, end) <= 0;
    return isDateOnOrBeforeEnd;
  }
  return true;
}
export function getDateInRange(
  date: Temporal.PlainDate,
  start?: Temporal.PlainDate,
  end?: Temporal.PlainDate,
) {
  if (start != null) {
    // i.e. date < start
    const isDateBeforeStart = Temporal.PlainDate.compare(date, start) < 0;
    if (isDateBeforeStart) {
      return start;
    }
  }
  if (end != null) {
    // i.e. date > end
    const isDateAfterEnd = Temporal.PlainDate.compare(date, end) > 0;
    if (isDateAfterEnd) {
      return end;
    }
  }
  return date;
}
