import { Button, Flex, Select, Text, TextField } from '@radix-ui/themes';
import type { SubmitEvent } from 'react';
import { useCallback, useId, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { CurrencySelect } from '../common/CurrencySelect/CurrencySelect';
import { DateTimePicker } from '../common/DatePicker2/DateTimePicker';
import { DateTimePickerMode } from '../common/DatePicker2/DateTimePickerMode';
import { TimeZoneSelect } from '../common/TimeZoneSelect/TimeZoneSelect';
import { dangerToken } from '../common/ui';
import {
  ALL_CURRENCIES,
  getDefaultCurrencyForRegion,
} from '../data/intl/currencies';
import { REGIONS_LIST } from '../data/intl/regions';
import {
  ALL_TIMEZONES,
  getDefaultTimezoneForRegion,
} from '../data/intl/timezones';
import { useBoundStore } from '../data/store';
import { RouteTrip } from '../Routes/routes';
import { dbAddTrip, dbUpdateTrip } from './db';
import {
  type DestinationArrival,
  DestinationEditor,
} from './destinations/DestinationEditor';
import {
  type TripDestination,
  validateDestinations,
} from './destinations/destinations';
import { TripFormMode } from './TripFormMode';
import {
  TripSharingLevel,
  type TripSharingLevelType,
} from './tripSharingLevel';

export function TripForm({
  mode,
  tripId,
  tripStartDateTime,
  tripEndDateTime,
  tripTitle,
  tripTimeZone,
  tripRegion,
  tripDestinations,
  arrivals,
  dayPlans,
  tripCurrency,
  tripOriginCurrency,
  tripOriginRegion,
  tripOriginTimeZone,
  tripSharingLevel,
  userId,
  onFormSuccess,
  onFormCancel,
}: {
  mode: TripFormMode;
  tripId?: string;
  tripStartDateTime: Temporal.PlainDate | undefined;
  tripEndDateTime: Temporal.PlainDate | undefined;
  tripTitle: string;
  tripTimeZone: string;
  tripRegion: string;
  tripDestinations?: TripDestination[];
  arrivals?: DestinationArrival[];
  dayPlans?: { id: string; name: string; date: string }[];
  tripCurrency: string;
  tripOriginCurrency: string;
  tripOriginRegion: string;
  tripOriginTimeZone: string;
  tripSharingLevel: TripSharingLevelType;
  userId?: string;
  onFormSuccess: () => void;
  onFormCancel: () => void;
}) {
  const [, setLocation] = useLocation();
  const idTitle = useId();
  const idTimeZone = useId();
  const idCurrency = useId();
  const idOriginCurrency = useId();
  const idRegion = useId();
  const idOriginRegion = useId();
  const idOriginTimeZone = useId();
  const regionTrigger = useRef<HTMLButtonElement>(null);
  const publishToast = useBoundStore((state) => state.publishToast);
  const canAddDestinations = useBoundStore(
    (state) => state.currentUser?.experimentalFeatures === true,
  );
  const [isFormLoading, setIsFormLoading] = useState(false);
  const [currentTimeZone, setCurrentTimeZone] = useState(tripTimeZone);
  const [currentRegion, setCurrentRegion] = useState(tripRegion);
  const [currentCurrency, setCurrentCurrency] = useState(tripCurrency);
  const [currentOriginCurrency, setCurrentOriginCurrency] =
    useState(tripOriginCurrency);
  const [currentOriginRegion, setCurrentOriginRegion] =
    useState(tripOriginRegion);
  const [currentOriginTimeZone, setCurrentOriginTimeZone] =
    useState(tripOriginTimeZone);
  const [currentStartDate, setCurrentStartDate] = useState<
    Temporal.PlainDate | undefined
  >(tripStartDateTime);
  const [currentEndDate, setCurrentEndDate] = useState<
    Temporal.PlainDate | undefined
  >(tripEndDateTime);

  const [editedDestinations, setEditedDestinations] =
    useState<TripDestination[]>();
  const [showDestinations, setShowDestinations] = useState(
    Boolean(tripDestinations?.length),
  );
  const [isDestinationDraft, setIsDestinationDraft] = useState(false);
  const [openNewDestination, setOpenNewDestination] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [destinationIssue, setDestinationIssue] =
    useState<ReturnType<typeof validateDestinations>>();

  // Handler for start date changes
  const handleStartDateChange = useCallback(
    (date: Temporal.PlainDate | Temporal.PlainDateTime | undefined) => {
      setDestinationIssue(undefined);
      if (date instanceof Temporal.PlainDateTime) {
        setCurrentStartDate(date.toPlainDate());
      } else {
        setCurrentStartDate(date);
      }
    },
    [],
  );

  // Handler for end date changes
  const handleEndDateChange = useCallback(
    (date: Temporal.PlainDate | Temporal.PlainDateTime | undefined) => {
      setDestinationIssue(undefined);
      if (date instanceof Temporal.PlainDateTime) {
        setCurrentEndDate(date.toPlainDate());
      } else {
        setCurrentEndDate(date);
      }
    },
    [],
  );

  // Handler for timezone change
  const handleTimeZoneChange = useCallback((newTimeZone: string) => {
    setDestinationIssue(undefined);
    setCurrentTimeZone(newTimeZone);
  }, []);

  // Handler for region change to auto-populate timezone
  const handleRegionChange = useCallback(
    (newRegion: string) => {
      setCurrentRegion(newRegion);

      // Only auto-set timezone if it's not already set (for new trips) or if user hasn't manually changed it
      if (mode === TripFormMode.New || currentTimeZone === tripTimeZone) {
        const defaultTimezone = getDefaultTimezoneForRegion(newRegion);
        if (defaultTimezone && ALL_TIMEZONES.includes(defaultTimezone)) {
          handleTimeZoneChange(defaultTimezone);
        }
      }
      if (mode === TripFormMode.New || currentCurrency === tripCurrency) {
        const defaultCurrency = getDefaultCurrencyForRegion(newRegion);
        if (defaultCurrency && ALL_CURRENCIES.includes(defaultCurrency)) {
          setCurrentCurrency(defaultCurrency);
        }
      }
    },
    [
      mode,
      currentTimeZone,
      tripTimeZone,
      currentCurrency,
      tripCurrency,
      handleTimeZoneChange,
    ],
  );
  const handleOriginRegionChange = useCallback(
    (newRegion: string) => {
      setCurrentOriginRegion(newRegion);
      if (
        mode === TripFormMode.New ||
        currentOriginCurrency === tripOriginCurrency
      ) {
        const defaultCurrency = getDefaultCurrencyForRegion(newRegion);
        if (defaultCurrency && ALL_CURRENCIES.includes(defaultCurrency)) {
          setCurrentOriginCurrency(defaultCurrency);
        }
      }
      if (
        mode === TripFormMode.New ||
        currentOriginTimeZone === tripOriginTimeZone
      ) {
        const defaultTimezone = getDefaultTimezoneForRegion(newRegion);
        if (defaultTimezone && ALL_TIMEZONES.includes(defaultTimezone)) {
          setCurrentOriginTimeZone(defaultTimezone);
        }
      }
    },
    [
      mode,
      currentOriginCurrency,
      tripOriginCurrency,
      currentOriginTimeZone,
      tripOriginTimeZone,
    ],
  );
  const handleOriginTimeZoneChange = useCallback((newTimeZone: string) => {
    setCurrentOriginTimeZone(newTimeZone);
  }, []);

  const handleEditFirstDestination = useCallback(() => {
    regionTrigger.current?.focus();
  }, []);

  const handleForm = useCallback(() => {
    return async (elForm: HTMLFormElement) => {
      setErrorMessage('');
      setDestinationIssue(undefined);
      if (!elForm.reportValidity()) {
        setIsFormLoading(false);
        return;
      }
      const formData = new FormData(elForm);
      const title = (formData.get('title') as string | null) ?? '';
      const dateStartForDb = currentStartDate;
      const dateEndForDb = currentEndDate?.add({ days: 1 });
      const timeZone = currentTimeZone;
      const region = currentRegion;
      const currency = currentCurrency;
      const originCurrency =
        (formData.get('originCurrency') as string | null) ?? '';
      const originRegion = currentOriginRegion;
      const originTimeZone = currentOriginTimeZone;
      console.log('TripForm', {
        mode,
        location,
        tripId,
        title,
        timeZone,
        region,
        currency,
        originCurrency,
        originRegion,
        dateStartDateTime: dateStartForDb,
        dateEndDateTime: dateEndForDb,
      });
      if (
        !title ||
        !currentStartDate ||
        !currentEndDate ||
        !dateStartForDb ||
        !dateEndForDb ||
        !timeZone ||
        !currency ||
        !originCurrency ||
        !region
      ) {
        setIsFormLoading(false);
        return;
      }
      // compare(date1, date2) returns 1 if date1 > date2, 0 if equal, -1 if date1 < date2
      if (Temporal.PlainDate.compare(currentStartDate, currentEndDate) > 0) {
        setErrorMessage('Start date cannot be after end date');
        setIsFormLoading(false);
        return;
      }
      if (isDestinationDraft) {
        setIsFormLoading(false);
        return;
      }
      const timestampStart =
        dateStartForDb.toZonedDateTime(timeZone).epochMilliseconds;
      const timestampEnd =
        dateEndForDb.toZonedDateTime(timeZone).epochMilliseconds;
      const invalid = validateDestinations(
        editedDestinations ?? tripDestinations ?? [],
        timestampStart,
        timestampEnd,
      );
      if (invalid) {
        setDestinationIssue(invalid);
        setIsFormLoading(false);
        return;
      }
      if (mode === TripFormMode.Edit && tripId) {
        try {
          await dbUpdateTrip({
            id: tripId,
            title,
            timeZone,
            timestampStart: dateStartForDb.toZonedDateTime(timeZone).toInstant()
              .epochMilliseconds,
            timestampEnd: dateEndForDb.toZonedDateTime(timeZone).toInstant()
              .epochMilliseconds,
            region,
            currency,
            originCurrency,
            originRegion,
            originTimeZone,
            sharingLevel: tripSharingLevel,
            destinations: editedDestinations,
          });
        } catch (error) {
          setErrorMessage(
            error instanceof Error ? error.message : 'Could not save trip.',
          );
          setIsFormLoading(false);
          return;
        }
        publishToast({
          root: {},
          title: { children: `Trip ${title} edited` },
          close: {},
        });
        elForm.reset();
        setIsFormLoading(false);
        onFormSuccess();
      } else if (mode === TripFormMode.New && userId) {
        const { id: newId, result } = await dbAddTrip(
          {
            title,
            timeZone,
            timestampStart: dateStartForDb.toZonedDateTime(timeZone).toInstant()
              .epochMilliseconds,
            timestampEnd: dateEndForDb.toZonedDateTime(timeZone).toInstant()
              .epochMilliseconds,
            region,
            currency,
            originCurrency,
            originRegion,
            originTimeZone,
            sharingLevel: TripSharingLevel.Private,
          },
          {
            userId,
          },
        );
        console.log('!dbAddTrip', newId, result);

        publishToast({
          root: {},
          title: { children: `Trip ${title} added` },
          close: {},
        });
        elForm.reset();
        setIsFormLoading(false);
        onFormSuccess();

        setLocation(RouteTrip.asRouteTarget(newId));
      } else {
        // Shouldn't reach this block, but included for completeness
        elForm.reset();
        setIsFormLoading(false);
        onFormSuccess();
      }
    };
  }, [
    mode,
    publishToast,
    onFormSuccess,
    tripId,
    userId,
    setLocation,
    tripSharingLevel,
    currentTimeZone,
    currentRegion,
    currentCurrency,
    currentOriginRegion,
    currentOriginTimeZone,
    currentStartDate,
    currentEndDate,
    editedDestinations,
    isDestinationDraft,
    tripDestinations,
  ]);
  const fieldSelectRegion = useMemo(() => {
    return (
      <Select.Root
        name="region"
        value={currentRegion}
        onValueChange={handleRegionChange}
        required
        disabled={isFormLoading}
      >
        <Select.Trigger id={idRegion} ref={regionTrigger} />
        <Select.Content>
          {REGIONS_LIST.map(([regionCode, regionName]) => {
            return (
              <Select.Item key={regionCode} value={regionCode}>
                {regionName}
              </Select.Item>
            );
          })}
        </Select.Content>
      </Select.Root>
    );
  }, [currentRegion, idRegion, isFormLoading, handleRegionChange]);

  const onFormInput = useCallback(() => {
    setErrorMessage('');
  }, []);

  const onFormSubmit = useCallback(
    (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const elForm = event.currentTarget;
      setIsFormLoading(true);
      void handleForm()(elForm);
    },
    [handleForm],
  );

  return (
    <form onInput={onFormInput} onSubmit={onFormSubmit}>
      <Flex direction="column" gap="2">
        <Text as="label" htmlFor={idTitle}>
          Trip name{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
        </Text>
        <TextField.Root
          defaultValue={tripTitle}
          placeholder="Enter trip name"
          name="title"
          type="text"
          id={idTitle}
          required
          disabled={isFormLoading}
        />

        <Text as="label" htmlFor={idRegion}>
          {showDestinations
            ? 'First destination region'
            : "Destination's region"}{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
          <br />
          <Text weight="light" size="1">
            This will be used as the general location when selecting coordinates
            in activities. Selecting a region will auto-populate the timezone
            field.
          </Text>
        </Text>
        {fieldSelectRegion}

        <Text as="label" htmlFor={idTimeZone}>
          {showDestinations
            ? 'First destination time zone'
            : "Destination's default time zone"}{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
        </Text>
        <TimeZoneSelect
          name="timeZone"
          id={idTimeZone}
          value={currentTimeZone}
          isFormLoading={isFormLoading}
          handleChange={handleTimeZoneChange}
        />

        <Text as="label">
          Start date{' '}
          <Text weight="light" size="1">
            (in destination's default time zone; required)
          </Text>
        </Text>
        <DateTimePicker
          value={currentStartDate}
          onChange={handleStartDateChange}
          mode={DateTimePickerMode.Date}
          disabled={isFormLoading}
          name="startDate"
          required
          aria-label="Trip start date"
          placeholder="Select start date"
        />

        <Text as="label">
          End date{' '}
          <Text weight="light" size="1">
            (in destination's default time zone; required)
          </Text>
        </Text>
        <DateTimePicker
          value={currentEndDate}
          onChange={handleEndDateChange}
          mode={DateTimePickerMode.Date}
          disabled={isFormLoading}
          name="endDate"
          required
          aria-label="Trip end date"
          placeholder="Select end date"
          min={currentStartDate}
        />

        <Text as="label" htmlFor={idCurrency}>
          {showDestinations
            ? 'First destination currency'
            : "Destination's currency"}{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
          <br />
          <Text weight="light" size="1">
            This will be used as the default currency in expenses.
            {mode === TripFormMode.Edit
              ? ' Editing this value will not change existing expenses '
              : null}
          </Text>
        </Text>
        <CurrencySelect
          name="currency"
          id={idCurrency}
          value={currentCurrency}
          isFormLoading={isFormLoading}
          handleChange={setCurrentCurrency}
        />

        <Text as="label" htmlFor={idOriginRegion}>
          Origin's region{' '}
          <Text weight="light" size="1">
            (optional)
          </Text>
          <br />
          <Text weight="light" size="1">
            Where you're travelling from. To auto-populate origin currency and
            time zone.
          </Text>
        </Text>
        <Select.Root
          name="originRegion"
          value={currentOriginRegion}
          onValueChange={handleOriginRegionChange}
          disabled={isFormLoading}
        >
          <Select.Trigger
            id={idOriginRegion}
            placeholder="Select an origin region…"
          />
          <Select.Content>
            {REGIONS_LIST.map(([regionCode, regionName]) => {
              return (
                <Select.Item key={regionCode} value={regionCode}>
                  {regionName}
                </Select.Item>
              );
            })}
          </Select.Content>
        </Select.Root>

        <Text as="label" htmlFor={idOriginTimeZone}>
          Origin's time zone{' '}
          <Text weight="light" size="1">
            (optional)
          </Text>
          <br />
          <Text weight="light" size="1">
            Time zone of where you're travelling from.
          </Text>
        </Text>
        <TimeZoneSelect
          name="originTimeZone"
          id={idOriginTimeZone}
          value={currentOriginTimeZone}
          isFormLoading={isFormLoading}
          handleChange={handleOriginTimeZoneChange}
        />

        <Text as="label" htmlFor={idOriginCurrency}>
          Origin's currency{' '}
          <Text weight="light" size="1">
            (required)
          </Text>
          <br />
          <Text weight="light" size="1">
            This will be used as the default origin's currency in expenses.
            {mode === TripFormMode.Edit
              ? ' Editing this value will not change existing expenses '
              : null}
          </Text>
        </Text>
        <CurrencySelect
          id={idOriginCurrency}
          name="originCurrency"
          value={currentOriginCurrency}
          isFormLoading={isFormLoading}
          handleChange={setCurrentOriginCurrency}
        />
      </Flex>
      {mode === TripFormMode.Edit &&
      (showDestinations || canAddDestinations) ? (
        <Flex mt="4" direction="column" gap="3">
          {showDestinations ? (
            <>
              <Text weight="medium">Destinations</Text>
              <DestinationEditor
                first={{
                  region: currentRegion,
                  timeZone: currentTimeZone,
                  currency: currentCurrency,
                  startDate: currentStartDate,
                }}
                endDate={currentEndDate}
                onEditFirst={handleEditFirstDestination}
                destinations={editedDestinations ?? tripDestinations ?? []}
                issue={destinationIssue}
                canAddDestination={canAddDestinations}
                onChange={(value) => {
                  setEditedDestinations(value);
                  setDestinationIssue(undefined);
                }}
                onDraftChange={setIsDestinationDraft}
                arrivals={arrivals}
                dayPlans={dayPlans}
                initialAdd={openNewDestination}
              />
            </>
          ) : (
            <Button
              type="button"
              style={{ alignSelf: 'start' }}
              variant="soft"
              onClick={() => {
                setOpenNewDestination(true);
                setIsDestinationDraft(true);
                setShowDestinations(true);
              }}
            >
              Add destination
            </Button>
          )}
        </Flex>
      ) : null}
      {mode === TripFormMode.Edit ? (
        <Flex mt="5">
          <Text size="1">
            <Text weight="bold" color={dangerToken} size="1">
              Warning:
            </Text>{' '}
            Changing trip start date, end date, and time zone may cause existing
            activities, accommodations, and day plans{' '}
            <Text weight="bold" size="1">
              to disappear from the trip view
            </Text>{' '}
            as existing activities, accommodations, and day plans' time zones
            are not changed, and therefore they may fall outside the new trip's
            date range.
          </Text>
        </Flex>
      ) : null}
      <Flex mt="5" justify="end">
        <Text color={dangerToken} size="2" aria-live="polite">
          {errorMessage}
        </Text>
      </Flex>
      <Flex gap="3" mt="2" justify="end">
        <Button
          type="button"
          size="2"
          variant="soft"
          color="gray"
          onClick={onFormCancel}
          loading={isFormLoading}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          size="2"
          variant="solid"
          loading={isFormLoading}
          disabled={isDestinationDraft}
        >
          Save
        </Button>
      </Flex>
    </form>
  );
}
