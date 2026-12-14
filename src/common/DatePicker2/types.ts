import type { DateTimePickerMode } from './DateTimePickerMode';

type DatePickerValue = Temporal.PlainDate | Temporal.PlainDateTime;
export type PickerValue = DatePickerValue | Temporal.PlainTime;

type CommonPickerProps = {
  clearable?: boolean;
  disabled?: boolean;

  name?: string; // For form submission
  required?: boolean; // For form validation
  'aria-describedby'?: string; // For linking to help text or error messages
  'aria-invalid'?: boolean; // For validation state
  'aria-label'?: string; // Custom label for trigger button
  placeholder?: string; // Custom placeholder text
  min?: Temporal.PlainDate | undefined;
  max?: Temporal.PlainDate | undefined;
};

export type DatePickerProps = CommonPickerProps &
  (
    | {
        mode:
          | typeof DateTimePickerMode.Date
          | typeof DateTimePickerMode.DateTime;
        value: DatePickerValue | undefined;
        onChange: (value: DatePickerValue | undefined) => void;
      }
    | {
        mode: typeof DateTimePickerMode.Time;
        value: Temporal.PlainTime | undefined;
        onChange: (value: Temporal.PlainTime | undefined) => void;
      }
  );

export type DatePickerState = {
  isOpen: boolean;
  focusedDate: Temporal.PlainDate;
  selectedDate: Temporal.PlainDate | undefined;
  hoveredDate: Temporal.PlainDate | undefined;
  focusedHour: number | undefined;
  focusedMinute: number | undefined;
  selectedHour: number | undefined;
  selectedMinute: number | undefined;
};
export type DatePickerAction =
  | { type: 'setValue'; value: PickerValue | undefined }
  | {
      type: 'setFocusedDate';
      date: Temporal.PlainDate;
    }
  | {
      type: 'setSelectedDate';
      date: Temporal.PlainDate;
    }
  | {
      type: 'setHoveredDate';
      date: Temporal.PlainDate;
    }
  | { type: 'setSelectedHour'; hour: number }
  | { type: 'setSelectedMinute'; minute: number }
  | { type: 'setFocusedHour'; hour: number }
  | { type: 'setFocusedMinute'; minute: number }
  | { type: 'clear' }
  | { type: 'toggle' }
  | { type: 'open' }
  | { type: 'close' };
