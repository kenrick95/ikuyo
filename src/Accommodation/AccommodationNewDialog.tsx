import { Box, Dialog } from '@radix-ui/themes';
import { useCallback, useMemo } from 'react';
import { CommonLargeDialogMaxWidth } from '../Dialog/ui';
import { useBoundStore } from '../data/store';
import { destinationAt, itinerary } from '../Trip/destinations/destinations';
import { useTripAccommodations } from '../Trip/store/hooks';
import type { TripSliceTrip } from '../Trip/store/types';
import { AccommodationForm } from './AccommodationForm/AccommodationForm';
import { AccommodationFormMode } from './AccommodationForm/AccommodationFormMode';
import { getDefaultAccommodationCheckInDate } from './defaultCheckInDate';

export function AccommodationNewDialog({
  trip,
  prefillData,
}: {
  trip: TripSliceTrip;
  prefillData?: {
    dayOfTrip: number;
    date?: string;
    instant?: number;
  };
}) {
  const popDialog = useBoundStore((state) => state.popDialog);
  const askToConfirmPopDialog = useBoundStore(
    (state) => state.askToConfirmPopDialog,
  );
  const accommodations = useTripAccommodations(trip.accommodationIds);
  const updatedTrip = useBoundStore((state) => state.trip[trip.id]);
  const destinations = useMemo(
    () => (trip.destinations?.length ? itinerary(trip) : undefined),
    [trip],
  );
  const handleFormCancel = useCallback(() => {
    askToConfirmPopDialog();
  }, [askToConfirmPopDialog]);

  const tripStartDateTime = Temporal.Instant.fromEpochMilliseconds(
    trip.timestampStart,
  )
    .toZonedDateTimeISO(trip.timeZone)
    .toPlainDate();
  const tripEndDateTime = Temporal.Instant.fromEpochMilliseconds(
    trip.timestampEnd,
  )
    .toZonedDateTimeISO(trip.timeZone)
    .toPlainDate()
    .subtract({ days: 1 });

  const [
    accommodationCheckInDateTime,
    accommodationCheckOutDateTime,
    accommodationCheckInTimeZone,
    accommodationCheckOutTimeZone,
    prefilledSlotInstant,
  ] = useMemo(() => {
    if (prefillData?.instant !== undefined) {
      const instant = Temporal.Instant.fromEpochMilliseconds(
        prefillData.instant,
      );
      const timeZone = destinations
        ? destinationAt(destinations, instant).timeZone
        : trip.timeZone;
      const date = instant.toZonedDateTimeISO(timeZone).toPlainDate();
      return [
        date.toPlainDateTime({ hour: 15 }),
        date.add({ days: 1 }).toPlainDateTime({ hour: 11 }),
        timeZone,
        timeZone,
        instant,
      ] as const;
    }
    if (destinations) {
      const date = prefillData?.date
        ? Temporal.PlainDate.from(prefillData.date)
        : getDefaultAccommodationCheckInDate(trip, accommodations);
      const checkIn = date.toPlainDateTime({ hour: 15 });
      const destination = destinationAt(
        destinations,
        checkIn.toZonedDateTime(trip.timeZone).toInstant(),
      );
      return [
        checkIn,
        prefillData
          ? date.add({ days: 1 }).toPlainDateTime({ hour: 11 })
          : tripEndDateTime.toPlainDateTime({ hour: 11 }),
        destination.timeZone,
        destination.timeZone,
      ] as const;
    }
    if (prefillData) {
      // Calculate the start of the selected day
      const tripStart = Temporal.Instant.fromEpochMilliseconds(
        trip.timestampStart,
      ).toZonedDateTimeISO(trip.timeZone);
      const selectedDay = tripStart
        .add({ days: prefillData.dayOfTrip - 1 })
        .startOfDay();

      // Set check-in to 3pm on the selected day
      const checkInTime = selectedDay.with({ hour: 15 });
      // Set check-out to 11am the next day
      const checkOutTime = selectedDay.add({ days: 1 }).with({ hour: 11 });

      return [
        checkInTime.toPlainDateTime(),
        checkOutTime.toPlainDateTime(),
        checkInTime.timeZoneId,
        checkOutTime.timeZoneId,
      ] as const;
    }

    const defaultCheckInDate = getDefaultAccommodationCheckInDate(
      trip,
      accommodations,
    );

    // Default behavior when no prefillData
    return [
      defaultCheckInDate
        // Usually check-in is 3pm of the selected day
        .toPlainDateTime({ hour: 15 }),
      Temporal.Instant.fromEpochMilliseconds(trip.timestampEnd)
        .toZonedDateTimeISO(trip.timeZone)
        .subtract({
          days: 1,
        })
        // Usually check-out is 11am of the last day
        .with({ hour: 11 })
        .toPlainDateTime(),
      trip.timeZone,
      trip.timeZone,
    ] as const;
  }, [trip, accommodations, destinations, prefillData, tripEndDateTime]);

  return (
    <Dialog.Root open>
      <Dialog.Content
        maxWidth={CommonLargeDialogMaxWidth}
        onEscapeKeyDown={handleFormCancel}
      >
        <Dialog.Title>New Accommodation</Dialog.Title>
        <Dialog.Description size="2">
          Fill in the new accommodation details for this trip...
        </Dialog.Description>
        <Box height="16px" />{' '}
        <AccommodationForm
          mode={AccommodationFormMode.New}
          trip={updatedTrip ?? trip}
          destinations={destinations}
          prefilledSlotInstant={prefilledSlotInstant}
          tripTimeZone={trip.timeZone}
          tripStartDateTime={tripStartDateTime}
          tripEndDateTime={tripEndDateTime}
          tripRegion={trip.region}
          accommodationName=""
          accommodationAddress=""
          accommodationCheckInDateTime={accommodationCheckInDateTime}
          accommodationCheckOutDateTime={accommodationCheckOutDateTime}
          accommodationCheckInTimeZone={accommodationCheckInTimeZone}
          accommodationCheckOutTimeZone={accommodationCheckOutTimeZone}
          accommodationPhoneNumber=""
          accommodationNotes=""
          accommodationLocationLat={undefined}
          accommodationLocationLng={undefined}
          accommodationLocationZoom={undefined}
          onFormSuccess={popDialog}
          onFormCancel={handleFormCancel}
        />
      </Dialog.Content>
    </Dialog.Root>
  );
}
