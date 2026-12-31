import {
  Button,
  Dialog,
  Flex,
  Heading,
  Skeleton,
  Text,
} from '@radix-ui/themes';
import { useCallback } from 'react';
import { Attachments } from '../../Attachment/Attachments';
import { CommentGroupWithForm } from '../../Comment/CommentGroupWithForm';
import { COMMENT_GROUP_OBJECT_TYPE } from '../../Comment/db';
import { toFormat } from '../../common/dateTime/temporalFormatter';
import { useParseTextIntoNodes } from '../../common/text/parseTextIntoNodes';
import type { DialogContentProps } from '../../Dialog/DialogRoute';
import { useDeepBoundStore } from '../../data/store';
import { EMPTY_TRIP_PEOPLE } from '../../Trip/people/types';
import { canModifyTripContent } from '../../Trip/permissions';
import { useTrip } from '../../Trip/store/hooks';
import type { TripSliceAccommodation } from '../../Trip/store/types';
import { accommodationDates } from '../roomPlan';
import s from './AccommodationDialog.module.css';
import { AccommodationMap } from './AccommodationDialogMap';
import { AccommodationDialogMode } from './AccommodationDialogMode';
import { RoomPlanSummary } from './RoomPlanSummary';

export function AccommodationDialogContentView({
  data: accommodation,
  setMode,
  dialogContentProps,
  setDialogClosable,
  DialogTitleSection,
  loading,
}: DialogContentProps<TripSliceAccommodation>) {
  const { trip } = useTrip(accommodation?.tripId);
  const checkInZone = accommodation?.timeZoneCheckIn ?? trip?.timeZone;
  const checkOutZone = accommodation?.timeZoneCheckOut ?? trip?.timeZone;
  const checkIn =
    accommodation && checkInZone
      ? Temporal.Instant.fromEpochMilliseconds(
          accommodation.timestampCheckIn,
        ).toZonedDateTimeISO(checkInZone)
      : undefined;
  const checkOut =
    accommodation && checkOutZone
      ? Temporal.Instant.fromEpochMilliseconds(
          accommodation.timestampCheckOut,
        ).toZonedDateTimeISO(checkOutZone)
      : undefined;
  const accommodationCheckInStr = checkIn
    ? `${toFormat('d LLLL yyyy HH:mm', checkIn)} (${checkInZone})`
    : undefined;
  const accommodationCheckOutStr = checkOut
    ? `${toFormat('d LLLL yyyy HH:mm', checkOut)} (${checkOutZone})`
    : undefined;
  const notes = useParseTextIntoNodes(accommodation?.notes);
  const currentUser = useDeepBoundStore((state) => state.currentUser);
  const userCanEditOrDelete = canModifyTripContent(trip);

  const goToEditMode = useCallback(() => {
    setMode(AccommodationDialogMode.Edit);
  }, [setMode]);
  const goToDeleteMode = useCallback(() => {
    setMode(AccommodationDialogMode.Delete);
  }, [setMode]);
  const setDialogUnclosable = useCallback(() => {
    setDialogClosable(false);
  }, [setDialogClosable]);
  return (
    <Dialog.Content {...dialogContentProps}>
      <DialogTitleSection
        title={
          <>
            Accommodation:{' '}
            {accommodation?.name ?? <Skeleton>Hotel ABC</Skeleton>}
          </>
        }
      />
      <Flex
        gap="5"
        justify="between"
        direction={{ initial: 'column', md: 'row' }}
      >
        <Flex
          direction="column"
          gap="3"
          flexGrow="1"
          maxWidth={{ initial: '100%', md: '50%' }}
        >
          <Flex gap="3" mb="3" justify="start">
            <Button
              type="button"
              size="2"
              variant="soft"
              color="gray"
              onClick={userCanEditOrDelete ? goToEditMode : undefined}
              disabled={!userCanEditOrDelete}
            >
              Edit
            </Button>
            <Button
              type="button"
              size="2"
              variant="soft"
              color="gray"
              onClick={userCanEditOrDelete ? goToDeleteMode : undefined}
              disabled={!userCanEditOrDelete}
            >
              Delete
            </Button>
          </Flex>
          <Dialog.Description size="2">
            Accommodation details
          </Dialog.Description>
          <Heading as="h2" size="4">
            Name
          </Heading>
          <Text>{accommodation?.name ?? <Skeleton>Hotel ABC</Skeleton>}</Text>
          <Heading as="h2" size="4">
            Check In
          </Heading>
          <Text>
            {accommodationCheckInStr ?? (
              <Skeleton>1 January 2025 15:00</Skeleton>
            )}
          </Text>
          <Heading as="h2" size="4">
            Check Out
          </Heading>
          <Text>
            {accommodationCheckOutStr ?? (
              <Skeleton>2 January 2025 11:00</Skeleton>
            )}
          </Text>
          {(trip?.isCurrentUserTripMember || trip?.adminAccess) &&
            checkIn &&
            checkOut &&
            !!accommodation?.roomPlan?.length && (
              <RoomPlanSummary
                rooms={accommodation.roomPlan}
                people={trip.people ?? EMPTY_TRIP_PEOPLE}
                dates={accommodationDates(checkIn, checkOut)}
              />
            )}

          {accommodation?.address ? (
            <>
              <Heading as="h2" size="4">
                Address
              </Heading>
              <Text>{accommodation.address}</Text>
            </>
          ) : null}
          {accommodation?.phoneNumber ? (
            <>
              <Heading as="h2" size="4">
                Phone Number
              </Heading>
              <Text>{accommodation.phoneNumber}</Text>
            </>
          ) : null}
          {accommodation?.notes ? (
            <>
              <Heading as="h2" size="4">
                Notes
              </Heading>
              <Text className={s.notes}>{notes}</Text>
            </>
          ) : null}

          {accommodation?.locationLat != null &&
          accommodation?.locationLng != null ? (
            <AccommodationMap
              mapOptions={{
                lng: accommodation.locationLng,
                lat: accommodation.locationLat,
                zoom: accommodation.locationZoom ?? 9,
              }}
              marker={{
                lng: accommodation.locationLng,
                lat: accommodation.locationLat,
              }}
            />
          ) : null}
          <Attachments
            user={currentUser}
            trip={trip}
            kind="accommodations"
            id={accommodation?.id}
          />
        </Flex>
        <Flex
          direction="column"
          gap="3"
          flexGrow="1"
          maxWidth={{ initial: '100%', md: '50%' }}
        >
          <Heading as="h2" size="4">
            Comments
          </Heading>
          <CommentGroupWithForm
            tripId={accommodation?.tripId}
            objectId={accommodation?.id}
            objectType={COMMENT_GROUP_OBJECT_TYPE.ACCOMMODATION}
            user={currentUser}
            onFormFocus={setDialogUnclosable}
            commentGroupId={accommodation?.commentGroupId}
            isLoading={loading}
          />
        </Flex>
      </Flex>
    </Dialog.Content>
  );
}
