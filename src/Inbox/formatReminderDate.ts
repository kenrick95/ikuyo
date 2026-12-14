import { toFormat } from '../common/dateTime/temporalFormatter';

export function formatReminderDate(timestamp: number, timeZone: string) {
  const zonedDateTime =
    Temporal.Instant.fromEpochMilliseconds(timestamp).toZonedDateTimeISO(
      timeZone,
    );
  return `${toFormat('d MMMM yyyy HH:mm', zonedDateTime)} (${timeZone})`;
}
