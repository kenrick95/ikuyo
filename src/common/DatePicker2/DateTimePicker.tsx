/** biome-ignore-all lint/correctness/useHookAtTopLevel: Biome bug:https://github.com/biomejs/biome/issues/9195 */
import {
  ChevronDownIcon,
  ChevronUpIcon,
  Cross1Icon,
} from '@radix-ui/react-icons';
import { Button, Popover } from '@radix-ui/themes';
import {
  forwardRef,
  useCallback,
  useEffect,
  useReducer,
  useState,
} from 'react';
import { toFormat } from '../dateTime/temporalFormatter';
import { CalendarMonth, getDateInRange, isDateInRange } from './CalendarMonth';
import s from './DateTimePicker.module.css';
import { DateTimePickerMode } from './DateTimePickerMode';
import { LiveRegion } from './LiveRegion';
import { TimeSelector } from './TimeSelector';
import type {
  DatePickerAction,
  DatePickerProps,
  DatePickerState,
  PickerValue,
} from './types';

function selectionFromValue(value: PickerValue | undefined) {
  const date =
    value instanceof Temporal.PlainDateTime
      ? value.toPlainDate()
      : value instanceof Temporal.PlainDate
        ? value
        : undefined;
  const time =
    value instanceof Temporal.PlainDateTime ||
    value instanceof Temporal.PlainTime
      ? value
      : undefined;
  return {
    selectedDate: date,
    focusedHour: time?.hour,
    focusedMinute: time?.minute,
    selectedHour: time?.hour,
    selectedMinute: time?.minute,
  };
}

function datePickerReducer(
  state: DatePickerState,
  action: DatePickerAction,
): DatePickerState {
  // console.log(
  //   '!! datePickerReducer',
  //   action,
  //   'date' in action ? action.date?  : null,
  // );
  switch (action.type) {
    case 'setValue': {
      const selection = selectionFromValue(action.value);
      return {
        ...state,
        ...selection,
        focusedDate: selection.selectedDate ?? state.focusedDate,
      };
    }
    case 'setFocusedDate': {
      return { ...state, focusedDate: action.date };
    }
    case 'setFocusedHour': {
      return { ...state, focusedHour: action.hour };
    }
    case 'setFocusedMinute': {
      return { ...state, focusedMinute: action.minute };
    }
    case 'setSelectedDate': {
      return {
        ...state,
        selectedDate: action.date,
        focusedDate: action.date,
      };
    }
    case 'setSelectedHour': {
      return {
        ...state,
        selectedHour: action.hour,
        focusedHour: action.hour,
      };
    }
    case 'setSelectedMinute': {
      return {
        ...state,
        selectedMinute: action.minute,
        focusedMinute: action.minute,
      };
    }
    case 'setHoveredDate': {
      return { ...state, hoveredDate: action.date };
    }
    case 'toggle': {
      return { ...state, isOpen: !state.isOpen };
    }
    case 'close': {
      return { ...state, isOpen: false };
    }
    case 'open': {
      return { ...state, isOpen: true };
    }
    case 'clear': {
      return {
        ...state,
        ...selectionFromValue(undefined),
      };
    }
    default:
      return state;
  }
}

function DateTimePickerInner(
  props: DatePickerProps,
  ref: React.ForwardedRef<HTMLButtonElement>,
) {
  const [state, dispatch] = useReducer(datePickerReducer, props, (props) => {
    const selection = selectionFromValue(props.value);
    return {
      isOpen: false,
      focusedDate: selection.selectedDate ?? Temporal.Now.plainDateISO(),
      hoveredDate: undefined,
      ...selection,
    };
  });

  const timeOnly = props.mode === DateTimePickerMode.Time;
  useEffect(() => {
    dispatch({ type: 'setValue', value: props.value });
  }, [props.value]);

  const [liveMessage, setLiveMessage] = useState('');
  const handleFocusDay = useCallback((date: Temporal.PlainDate) => {
    dispatch({ type: 'setFocusedDate', date });
    setLiveMessage(`${toFormat('cccc, MMMM d, yyyy', date)}`);
  }, []);

  const handleSelectDay = useCallback((date: Temporal.PlainDate) => {
    dispatch({ type: 'setSelectedDate', date });
    setLiveMessage(`Selected ${toFormat('cccc, MMMM d, yyyy', date)}`);
  }, []);

  const handleSelectHour = useCallback((hour: number) => {
    dispatch({ type: 'setSelectedHour', hour });
    setLiveMessage(`Hour ${hour}`);
  }, []);

  const handleSelectMinute = useCallback((minute: number) => {
    dispatch({ type: 'setSelectedMinute', minute });
    setLiveMessage(`Minute ${minute}`);
  }, []);
  const handleFocusHour = useCallback((hour: number) => {
    dispatch({ type: 'setFocusedHour', hour });
  }, []);
  const handleFocusMinute = useCallback((minute: number) => {
    dispatch({ type: 'setFocusedMinute', minute });
  }, []);

  const handleHoverDay = useCallback((date: Temporal.PlainDate) => {
    dispatch({ type: 'setHoveredDate', date });
  }, []);
  const handleClearButtonClicked = useCallback(() => {
    if (!props.clearable) return;
    dispatch({ type: 'clear' });
    dispatch({ type: 'close' });
    props.onChange(undefined);
  }, [props.onChange, props.clearable]);
  const handleCancelButtonClicked = useCallback(() => {
    dispatch({ type: 'setValue', value: props.value });
    dispatch({ type: 'close' });
  }, [props.value]);

  const handleSubmit = useCallback(() => {
    const hour = state.selectedHour ?? 0;
    const minute = state.selectedMinute ?? 0;
    if (props.mode === DateTimePickerMode.Time) {
      props.onChange(new Temporal.PlainTime(hour, minute));
    } else if (state.selectedDate) {
      props.onChange(
        props.mode === DateTimePickerMode.DateTime
          ? state.selectedDate.toPlainDateTime({ hour, minute })
          : state.selectedDate,
      );
    }
    dispatch({ type: 'close' });
  }, [
    props.onChange,
    props.mode,
    state.selectedDate,
    state.selectedHour,
    state.selectedMinute,
  ]);

  const handleOkButtonClicked = useCallback(() => {
    handleSubmit();
  }, [handleSubmit]);

  const closePopoverContent = useCallback(() => {
    dispatch({ type: 'close' });
  }, []);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (open) {
        if (timeOnly) {
          dispatch({ type: 'setValue', value: props.value });
        } else {
          dispatch({
            type: 'setFocusedDate',
            date: getDateInRange(state.focusedDate, props.min, props.max),
          });
        }
        dispatch({ type: 'open' });
      } else {
        dispatch({ type: 'close' });
      }
    },
    [timeOnly, props.value, state.focusedDate, props.min, props.max],
  );

  const selectedDateInRange =
    !state.selectedDate ||
    isDateInRange(state.selectedDate, props.min, props.max);

  const prompts = {
    [DateTimePickerMode.Date]: 'Select date',
    [DateTimePickerMode.DateTime]: 'Select date & time',
    [DateTimePickerMode.Time]: 'Select time',
  };
  const prompt = prompts[props.mode];
  const formattedValue = timeOnly
    ? (props.value?.toString({ smallestUnit: 'minute' }) ?? '')
    : (props.value?.toString() ?? '');
  const visibleValue = timeOnly
    ? formattedValue || props.placeholder || prompt
    : props.value
      ? toFormat(
          props.mode === DateTimePickerMode.DateTime
            ? 'd LLLL yyyy HH:mm'
            : 'd LLLL yyyy',
          props.value,
        )
      : props.placeholder || prompt;

  return (
    <>
      {/* A11Y: Live region for screen reader announcements */}
      <LiveRegion message={liveMessage} />

      {/* A11Y: Hidden input for form integration */}
      {props.name && (
        <input
          type="hidden"
          name={props.name}
          value={formattedValue}
          required={props.required}
          aria-hidden="true"
        />
      )}

      <div className={s.datePicker}>
        <Popover.Root open={state.isOpen} onOpenChange={handleOpenChange}>
          <Popover.Trigger>
            <Button
              ref={ref}
              variant="outline"
              color="gray"
              className={s.triggerButton}
              aria-label={`${props['aria-label'] || prompt}: ${visibleValue}`}
              aria-describedby={props['aria-describedby']}
              aria-invalid={props['aria-invalid']}
              disabled={props.disabled}
            >
              {visibleValue}
              {state.isOpen ? (
                <ChevronUpIcon aria-hidden="true" />
              ) : (
                <ChevronDownIcon aria-hidden="true" />
              )}
            </Button>
          </Popover.Trigger>

          {props.clearable && (
            <Button
              type="button"
              variant="outline"
              color="gray"
              className={s.clearButton}
              onClick={handleClearButtonClicked}
              aria-label={timeOnly ? 'Clear time' : 'Clear date'}
              disabled={props.disabled || !props.value}
            >
              <Cross1Icon aria-hidden="true" />
            </Button>
          )}

          <Popover.Content
            className={s.pickerDialog}
            align="start"
            onEscapeKeyDown={closePopoverContent}
            minWidth={timeOnly ? '10rem' : '330px'}
            maxWidth="min(480px, 95vw)"
            avoidCollisions={true}
          >
            <div className={timeOnly ? undefined : s.calendarAndTime}>
              {!timeOnly && (
                <CalendarMonth
                  yearMonth={state.focusedDate}
                  focusedDate={state.focusedDate}
                  selectedDate={state.selectedDate}
                  onFocusDay={handleFocusDay}
                  onSelectDay={handleSelectDay}
                  onHoverDay={handleHoverDay}
                  max={props.max}
                  min={props.min}
                  disabled={props.disabled}
                  onLiveAnnouncement={setLiveMessage}
                />
              )}
              {props.mode !== DateTimePickerMode.Date && (
                <TimeSelector
                  minuteStep={timeOnly ? 1 : 5}
                  disabled={props.disabled}
                  focusedHour={state.focusedHour}
                  focusedMinute={state.focusedMinute}
                  selectedHour={state.selectedHour}
                  selectedMinute={state.selectedMinute}
                  onSelectHour={handleSelectHour}
                  onSelectMinute={handleSelectMinute}
                  onFocusHour={handleFocusHour}
                  onFocusMinute={handleFocusMinute}
                />
              )}
            </div>

            <div className={s.dialogButtons}>
              <Button
                type="button"
                variant="outline"
                disabled={props.disabled}
                onClick={handleCancelButtonClicked}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={props.disabled || !selectedDateInRange}
                variant="solid"
                onClick={handleOkButtonClicked}
              >
                OK
              </Button>
            </div>
          </Popover.Content>
        </Popover.Root>
      </div>
    </>
  );
}

export const DateTimePicker = forwardRef(DateTimePickerInner);
