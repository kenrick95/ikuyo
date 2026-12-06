import {
  Button,
  Flex,
  Switch,
  Text,
  TextArea,
  TextField,
} from '@radix-ui/themes';
import type { ChangeEvent, SubmitEvent } from 'react';
import { useCallback, useId, useMemo, useReducer, useState } from 'react';
import { DateTimePicker } from '../../common/DatePicker2/DateTimePicker';
import { DateTimePickerMode } from '../../common/DatePicker2/DateTimePickerMode';
import { TimeZoneSelect } from '../../common/TimeZoneSelect/TimeZoneSelect';
import { dangerToken } from '../../common/ui';
import { ApiError } from '../../data/apiClient';
import { useBoundStore } from '../../data/store';
import {
  DestinationPicker,
  useDestinationDefaults,
} from '../../Trip/destinations/DestinationDefaults';
import type { DestinationItinerary } from '../../Trip/destinations/destinations';
import type { TripSliceTrip } from '../../Trip/store/types';
import { AccommodationMap } from '../AccommodationDialog/AccommodationDialogMap';
import { dbAddAccommodation, dbUpdateAccommodation } from '../db';
import { type AccommodationRoom, accommodationDates } from '../roomPlan';
import { geocodingRequest } from './AccommodationFormGeocoding';
import {
  AccommodationFormMode,
  type AccommodationFormModeType,
} from './AccommodationFormMode';
import { RoomPlanFields } from './RoomPlanFields';
import {
  initialRoomPlanDraft,
  type RoomPlanAction,
  roomPlanDraftReducer,
} from './roomPlanDraft';

const EMPTY_ROOM_PLAN: AccommodationRoom[] = [];

interface LocationCoordinateState {
  enabled: boolean;
  lat: number | null | undefined;
  lng: number | null | undefined;
  zoom: number | null | undefined;
}

function coordinateStateReducer(
  state: LocationCoordinateState,
  action:
    | { type: 'setMapZoom'; zoom: number }
    | { type: 'setMarkerCoordinate'; lat: number; lng: number }
    | {
        type: 'setEnabled';
        lat: number | null | undefined;
        lng: number | null | undefined;
        zoom: number | null | undefined;
      }
    | {
        type: 'setDisabled';
      },
): LocationCoordinateState {
  switch (action.type) {
    case 'setEnabled':
      return {
        ...state,
        lat: action.lat,
        lng: action.lng,
        zoom: action.zoom,
        enabled: true,
      };
    case 'setDisabled':
      return {
        ...state,
        enabled: false,
      };
    case 'setMapZoom':
      return {
        ...state,
        zoom: action.zoom,
      };
    case 'setMarkerCoordinate':
      return {
        ...state,
        lat: action.lat,
        lng: action.lng,
      };
    default:
      return state;
  }
}

export function AccommodationForm({
  mode,
  accommodationId,
  trip,
  destinations,
  prefilledSlotInstant,
  accommodationRoomPlan = EMPTY_ROOM_PLAN,

  tripTimeZone,
  tripStartDateTime,
  tripEndDateTime,
  tripRegion,

  accommodationName,
  accommodationAddress,
  accommodationCheckInDateTime,
  accommodationCheckOutDateTime,
  accommodationCheckInTimeZone,
  accommodationCheckOutTimeZone,
  accommodationPhoneNumber,
  accommodationNotes,
  accommodationLocationLat,
  accommodationLocationLng,
  accommodationLocationZoom,
  onFormSuccess,
  onFormCancel,
}: {
  mode: AccommodationFormModeType;

  trip: TripSliceTrip;
  accommodationId?: string;
  accommodationRoomPlan?: AccommodationRoom[];

  tripTimeZone: string;
  tripStartDateTime: Temporal.PlainDate | undefined;
  /** Trip's final day */
  tripEndDateTime: Temporal.PlainDate | undefined;
  tripRegion: string;
  destinations?: DestinationItinerary;
  /** Timetable instant used to select the destination for the initial stay. */
  prefilledSlotInstant?: Temporal.Instant;

  accommodationName: string;
  accommodationAddress: string;
  accommodationCheckInDateTime: Temporal.PlainDateTime | undefined;
  accommodationCheckOutDateTime: Temporal.PlainDateTime | undefined;
  accommodationCheckInTimeZone: string | undefined;
  accommodationCheckOutTimeZone: string | undefined;

  accommodationPhoneNumber: string;
  accommodationNotes: string;
  accommodationLocationLat: number | null | undefined;
  accommodationLocationLng: number | null | undefined;
  accommodationLocationZoom: number | null | undefined;

  onFormSuccess: () => void;
  onFormCancel: () => void;
}) {
  const tripId = trip.id;
  const idName = useId();
  const idAddress = useId();
  const idPhoneNumber = useId();
  const idNotes = useId();
  const idCoordinates = useId();
  const publishToast = useBoundStore((state) => state.publishToast);
  const resetToast = useBoundStore((state) => state.resetToast);

  const [errorMessage, setErrorMessage] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [roomPlan, dispatchRoomPlan] = useReducer(
    roomPlanDraftReducer,
    initialRoomPlanDraft,
  );
  // Undefined means the room plan hasn't been edited in this form.
  const draftRoomPlan = roomPlan.rooms;
  const handleRoomPlanAction = useCallback(
    (action: RoomPlanAction) => {
      dispatchRoomPlan({ savedRooms: accommodationRoomPlan, action });
      setErrorMessage('');
    },
    [accommodationRoomPlan],
  );
  const [checkInDateTime, setCheckInDateTime] = useState<
    Temporal.PlainDateTime | undefined
  >(accommodationCheckInDateTime);
  const [checkOutDateTime, setCheckOutDateTime] = useState<
    Temporal.PlainDateTime | undefined
  >(accommodationCheckOutDateTime);

  const [initialCheckInZone, setCheckInTimeZone] = useState<string>(
    accommodationCheckInTimeZone ?? tripTimeZone,
  );
  const [initialCheckOutZone, setCheckOutTimeZone] = useState<string>(
    accommodationCheckOutTimeZone ?? tripTimeZone,
  );

  const [manualCheckInZone, setManualCheckInZone] = useState(false);
  const [manualCheckOutZone, setManualCheckOutZone] = useState(false);
  const [propertyAddress, setPropertyAddress] = useState(accommodationAddress);
  const defaults = useDestinationDefaults(
    destinations,
    checkInDateTime,
    propertyAddress,
    accommodationCheckInDateTime &&
      checkInDateTime?.equals(accommodationCheckInDateTime)
      ? prefilledSlotInstant
      : undefined,
  );
  const checkInTimeZone = manualCheckInZone
    ? initialCheckInZone
    : (defaults.selected?.timeZone ?? initialCheckInZone);
  const checkOutTimeZone =
    manualCheckOutZone || !destinations ? initialCheckOutZone : checkInTimeZone;

  const propertyRegion = defaults.selected?.region ?? tripRegion;
  const roomDates = useMemo(
    () =>
      checkInDateTime && checkOutDateTime
        ? accommodationDates(
            checkInDateTime.toZonedDateTime(checkInTimeZone),
            checkOutDateTime.toZonedDateTime(checkOutTimeZone),
          )
        : undefined,
    [checkInDateTime, checkInTimeZone, checkOutDateTime, checkOutTimeZone],
  );

  // Handlers for date changes
  const handleCheckInDateChange = useCallback(
    (newDate: Temporal.PlainDate | Temporal.PlainDateTime | undefined) => {
      if (newDate instanceof Temporal.PlainDate) {
        setCheckInDateTime(
          newDate.toPlainDateTime({ hour: 12, minute: 0, second: 0 }),
        );
      } else {
        setCheckInDateTime(newDate);
      }
      setErrorMessage(''); // Clear any date-related errors
    },
    [],
  );

  const handleCheckOutDateChange = useCallback(
    (newDate: Temporal.PlainDate | Temporal.PlainDateTime | undefined) => {
      if (newDate instanceof Temporal.PlainDate) {
        setCheckOutDateTime(
          newDate.toPlainDateTime({ hour: 12, minute: 0, second: 0 }),
        );
      } else {
        setCheckOutDateTime(newDate);
      }
      setErrorMessage(''); // Clear any date-related errors
    },
    [],
  );

  const [coordinateState, dispatchCoordinateState] = useReducer(
    coordinateStateReducer,
    {
      enabled:
        accommodationLocationLat != null && accommodationLocationLng != null,
      lat: accommodationLocationLat,
      lng: accommodationLocationLng,
      zoom: accommodationLocationZoom ?? 9,
    },
  );

  const setCoordinateEnabled = useCallback(
    async (enabled: boolean) => {
      if (enabled) {
        if (coordinateState.lat && coordinateState.lng) {
          dispatchCoordinateState({
            type: 'setEnabled',
            lat: coordinateState.lat,
            lng: coordinateState.lng,
            zoom: coordinateState.zoom,
          });
        } else {
          // if coordinates are not set, use geocoding from address to get the coordinates
          const elAddress = document.getElementById(
            idAddress,
          ) as HTMLInputElement;
          const address = elAddress.value;
          const [lng, lat, zoom] = await geocodingRequest(
            address,
            propertyRegion,
          );
          dispatchCoordinateState({
            type: 'setEnabled',
            lat: lat,
            lng: lng,
            zoom: zoom ?? coordinateState.zoom,
          });
        }
      } else {
        dispatchCoordinateState({
          type: 'setDisabled',
        });
      }
    },
    [
      idAddress,
      propertyRegion,
      coordinateState.lat,
      coordinateState.lng,
      coordinateState.zoom,
    ],
  );

  const setMarkerCoordinate = useCallback(
    async (coordinate: { lng: number; lat: number }) => {
      dispatchCoordinateState({
        type: 'setMarkerCoordinate',
        lat: coordinate.lat,
        lng: coordinate.lng,
      });
    },
    [],
  );

  const setMapZoom = useCallback(async (zoom: number) => {
    dispatchCoordinateState({
      type: 'setMapZoom',
      zoom: zoom,
    });
  }, []);

  const handleSubmit = useCallback(() => {
    return async (elForm: HTMLFormElement) => {
      setErrorMessage('');
      // TIL: https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/setCustomValidity
      // HTMLInputElement.setCustomValidity()
      // seems quite hard to use... need to call setCustomValidity again after invalid, before "submit" event
      if (!elForm.reportValidity()) {
        return;
      }
      const formData = new FormData(elForm);
      const name = (formData.get('name') as string | null) ?? '';
      const address = (formData.get('address') as string | null) ?? '';
      const phoneNumber = (formData.get('phoneNumber') as string | null) ?? '';
      const notes = (formData.get('notes') as string | null) ?? '';
      const timeCheckInDate = checkInDateTime;
      const timeCheckOutDate = checkOutDateTime;
      const zonedCheckInDateTime =
        timeCheckInDate?.toZonedDateTime(checkInTimeZone);
      const zonedCheckOutDateTime =
        timeCheckOutDate?.toZonedDateTime(checkOutTimeZone);
      console.log('AccommodationForm', {
        mode,
        accommodationId,
        tripId,
        name,
        address,
        phoneNumber,
        notes,
        timeCheckInDate,
        timeCheckOutDate,
        coordinateState,
      });
      if (
        !name ||
        !timeCheckInDate ||
        !timeCheckOutDate ||
        !zonedCheckInDateTime ||
        !zonedCheckOutDateTime
      ) {
        return;
      }
      if (
        Temporal.ZonedDateTime.compare(
          zonedCheckOutDateTime,
          zonedCheckInDateTime,
        ) < 0
      ) {
        setErrorMessage('Check out time must be after check in time');
        return;
      }
      // check in time cannot be earlier than trip start time
      if (
        tripStartDateTime &&
        Temporal.ZonedDateTime.compare(
          zonedCheckInDateTime,
          tripStartDateTime.toZonedDateTime(tripTimeZone),
        ) < 0
      ) {
        setErrorMessage('Check in time cannot be earlier than trip start time');
        return;
      }
      // check out time cannot be later than trip end time
      if (
        tripEndDateTime &&
        Temporal.ZonedDateTime.compare(
          zonedCheckOutDateTime,
          tripEndDateTime.toZonedDateTime(tripTimeZone).add({ days: 1 }),
        ) > 0
      ) {
        setErrorMessage('Check out time cannot be later than trip end time');
        return;
      }
      if (mode === AccommodationFormMode.Edit && accommodationId) {
        const { undo } = await dbUpdateAccommodation({
          id: accommodationId,
          name,
          address,
          timestampCheckIn: zonedCheckInDateTime.epochMilliseconds,
          timestampCheckOut: zonedCheckOutDateTime.epochMilliseconds,
          timeZoneCheckIn: checkInTimeZone,
          timeZoneCheckOut: checkOutTimeZone,
          phoneNumber,
          notes,
          ...(draftRoomPlan && { roomPlan: draftRoomPlan }),
          locationLat: coordinateState.enabled ? coordinateState.lat : null,
          locationLng: coordinateState.enabled ? coordinateState.lng : null,
          locationZoom: coordinateState.enabled ? coordinateState.zoom : null,
        });
        resetToast();
        publishToast({
          root: { duration: 15_000 },
          title: { children: `Accommodation ${name} updated` },
          action: {
            children: 'Undo',
            altText: `Undo edit of accommodation ${name}`,
            onClick: async () => {
              await undo();
              resetToast();
              publishToast({
                root: {},
                title: { children: `Undone edit of accommodation ${name}` },
                close: {},
              });
            },
          },
          close: {},
        });
      } else if (mode === AccommodationFormMode.New && tripId) {
        const { undo } = await dbAddAccommodation(
          {
            name,
            address,
            timestampCheckIn: zonedCheckInDateTime.epochMilliseconds,
            timestampCheckOut: zonedCheckOutDateTime.epochMilliseconds,
            timeZoneCheckIn: checkInTimeZone,
            timeZoneCheckOut: checkOutTimeZone,
            phoneNumber,
            notes,
            ...(draftRoomPlan && { roomPlan: draftRoomPlan }),
            locationLat: coordinateState.enabled ? coordinateState.lat : null,
            locationLng: coordinateState.enabled ? coordinateState.lng : null,
            locationZoom: coordinateState.enabled ? coordinateState.zoom : null,
          },
          {
            tripId: tripId,
          },
        );
        resetToast();
        publishToast({
          root: { duration: 15_000 },
          title: { children: `Accommodation ${name} added` },
          action: {
            children: 'Undo',
            altText: `Undo creation of accommodation ${name}`,
            onClick: async () => {
              await undo();
              resetToast();
              publishToast({
                root: {},
                title: { children: `Undone creation of accommodation ${name}` },
                close: {},
              });
            },
          },
          close: {},
        });
      }

      elForm.reset();
      onFormSuccess();
    };
  }, [
    accommodationId,
    mode,
    publishToast,
    resetToast,
    onFormSuccess,
    tripId,
    tripEndDateTime,
    tripStartDateTime,
    tripTimeZone,
    coordinateState,
    checkInDateTime,
    checkOutDateTime,
    checkInTimeZone,
    checkOutTimeZone,
    draftRoomPlan,
  ]);

  const handleTimeZoneCheckInChange = useCallback((newTimeZone: string) => {
    setManualCheckInZone(true);
    setCheckInTimeZone(newTimeZone);
  }, []);
  const handleTimeZoneCheckOutChange = useCallback((newTimeZone: string) => {
    setManualCheckOutZone(true);
    setCheckOutTimeZone(newTimeZone);
  }, []);

  const handleAddressChange = useCallback(
    (event: ChangeEvent<HTMLTextAreaElement>) => {
      setPropertyAddress(event.currentTarget.value);
    },
    [],
  );

  const onFormInput = useCallback(() => {
    setErrorMessage('');
  }, []);

  const onFormSubmit = useCallback(
    async (event: SubmitEvent<HTMLFormElement>) => {
      // A form in the portaled People dialog can bubble through this form in React.
      if (event.target !== event.currentTarget) return;
      event.preventDefault();
      if (isSaving) return;
      if (!manualCheckInZone && !defaults.validate()) return;
      setIsSaving(true);
      try {
        await handleSubmit()(event.currentTarget);
      } catch (error) {
        setErrorMessage(
          error instanceof ApiError && error.status === 422
            ? error.message
            : 'Could not save the accommodation. Try again.',
        );
      } finally {
        setIsSaving(false);
      }
    },
    [handleSubmit, manualCheckInZone, defaults.validate, isSaving],
  );

  return (
    <form onInput={onFormInput} onSubmit={onFormSubmit}>
      <Flex direction="column" gap="2">
        <Text as="label" htmlFor={idName}>
          Accommodation name{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
        </Text>
        <TextField.Root
          defaultValue={accommodationName}
          placeholder="Enter accommodation name (e.g. Hotel California, etc.)"
          name="name"
          type="text"
          id={idName}
          required
        />
        <Text as="label" htmlFor={idAddress}>
          Address
        </Text>
        <TextArea
          value={propertyAddress}
          onChange={handleAddressChange}
          placeholder="Enter accommodation address"
          name="address"
          id={idAddress}
          style={{ minHeight: 80 }}
        />
        <Text as="label" htmlFor={idCoordinates}>
          Set location coordinates
        </Text>
        <Switch
          name="coordinatesEnabled"
          id={idCoordinates}
          checked={coordinateState.enabled}
          onCheckedChange={setCoordinateEnabled}
        />
        {coordinateState.enabled ? (
          <AccommodationMap
            mapOptions={{
              lng: coordinateState.lng ?? 0,
              lat: coordinateState.lat ?? 0,
              zoom: coordinateState.zoom ?? 9,
              region: propertyRegion,
            }}
            marker={
              coordinateState.lng != null && coordinateState.lat != null
                ? {
                    lng: coordinateState.lng,
                    lat: coordinateState.lat,
                  }
                : undefined
            }
            setMarkerCoordinate={setMarkerCoordinate}
            setMapZoom={setMapZoom}
          />
        ) : null}
        <Text as="label" htmlFor="timeZoneCheckIn">
          Check in time zone{' '}
          <Text weight="light" size="1">
            (required; trip default time zone is {tripTimeZone})
          </Text>
        </Text>
        {!manualCheckInZone && <DestinationPicker defaults={defaults} />}
        <TimeZoneSelect
          id="timeZoneCheckIn"
          name="timeZoneCheckIn"
          value={checkInTimeZone}
          handleChange={handleTimeZoneCheckInChange}
          isFormLoading={false}
        />
        <Text as="label">
          Check in time{' '}
          <Text weight="light" size="1">
            (required; in {checkInTimeZone} time zone)
          </Text>
        </Text>
        <DateTimePicker
          value={checkInDateTime}
          onChange={handleCheckInDateChange}
          mode={DateTimePickerMode.DateTime}
          name="timeCheckIn"
          required
          aria-label="Accommodation check in time"
          placeholder="Select check in time"
          min={tripStartDateTime}
          max={tripEndDateTime}
        />
        <Text as="label" htmlFor="timeZoneCheckOut">
          Check out time zone{' '}
          <Text weight="light" size="1">
            (required; trip default time zone is {tripTimeZone})
          </Text>
        </Text>
        <TimeZoneSelect
          id="timeZoneCheckOut"
          name="timeZoneCheckOut"
          value={checkOutTimeZone}
          handleChange={handleTimeZoneCheckOutChange}
          isFormLoading={false}
        />
        <Text as="label">
          Check out time{' '}
          <Text weight="light" size="1">
            (required; in {checkOutTimeZone} time zone)
          </Text>
        </Text>
        <DateTimePicker
          value={checkOutDateTime}
          onChange={handleCheckOutDateChange}
          mode={DateTimePickerMode.DateTime}
          name="timeCheckOut"
          required
          aria-label="Accommodation check out time"
          placeholder="Select check out time"
          min={tripStartDateTime}
          max={tripEndDateTime}
        />
        <RoomPlanFields
          rooms={draftRoomPlan ?? accommodationRoomPlan}
          trip={trip}
          dates={roomDates}
          selectedGuests={roomPlan.selectedGuests}
          dispatch={handleRoomPlanAction}
        />
        <Text as="label" htmlFor={idPhoneNumber}>
          Phone number
        </Text>
        <TextField.Root
          defaultValue={accommodationPhoneNumber}
          placeholder="Enter accommodation's phone number"
          name="phoneNumber"
          id={idPhoneNumber}
          type="tel"
        />
        <Text as="label" htmlFor={idNotes}>
          Notes
        </Text>
        <TextArea
          defaultValue={accommodationNotes}
          placeholder="Any notes on the accommodation?"
          name="notes"
          id={idNotes}
          style={{ minHeight: 240 }}
        />
      </Flex>
      <Flex mt="5" justify="end">
        <Text color={dangerToken} size="2" role="status">
          {errorMessage}&nbsp;
        </Text>
      </Flex>
      <Flex gap="3" mt="2" justify="end">
        <Button
          type="button"
          size="2"
          variant="soft"
          color="gray"
          disabled={isSaving}
          onClick={onFormCancel}
        >
          Cancel
        </Button>
        <Button type="submit" size="2" variant="solid" loading={isSaving}>
          Save
        </Button>
      </Flex>
    </form>
  );
}
