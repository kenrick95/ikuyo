export type RoomAssignment = {
  id: string;
  personId: string;
  /** Property-local dates. Both omitted means the whole accommodation stay. */
  checkIn?: string | null;
  checkOut?: string | null;
};

export type AccommodationRoom = {
  id: string;
  name?: string | null;
  capacity?: number | null;
  assignments: RoomAssignment[];
};

export function roomName(room: AccommodationRoom, index: number) {
  return room.name?.trim() || `Room ${index + 1}`;
}

export function accommodationDates(
  checkIn: Temporal.ZonedDateTime,
  checkOut: Temporal.ZonedDateTime,
) {
  return {
    checkIn: checkIn.toPlainDate(),
    checkOut: checkOut.withTimeZone(checkIn.timeZoneId).toPlainDate(),
  };
}

export type AccommodationDates = ReturnType<typeof accommodationDates>;
