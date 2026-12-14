export const DateTimePickerMode = {
  Date: 'date',
  DateTime: 'datetime',
  Time: 'time',
} as const;
export type DateTimePickerModeType =
  (typeof DateTimePickerMode)[keyof typeof DateTimePickerMode];
