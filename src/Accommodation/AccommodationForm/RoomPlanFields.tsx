import { Button, Flex, Heading, Text, TextField } from '@radix-ui/themes';
import {
  type ChangeEvent,
  type Dispatch,
  memo,
  type RefObject,
  useCallback,
  useId,
  useMemo,
  useRef,
} from 'react';
import { id } from '../../data/id';
import { TripPeopleDialog } from '../../Trip/people/TripPeopleDialog';
import { EMPTY_TRIP_PEOPLE, type TripPerson } from '../../Trip/people/types';
import type { TripSliceTrip } from '../../Trip/store/types';
import s from '../RoomPlan.module.css';
import {
  type AccommodationDates,
  type AccommodationRoom,
  type RoomAssignment,
  roomName,
} from '../roomPlan';
import type { RoomPlanAction } from './roomPlanDraft';

export function RoomPlanFields({
  rooms,
  trip,
  dates,
  selectedGuests,
  dispatch,
}: {
  rooms: AccommodationRoom[];
  trip: TripSliceTrip;
  dates?: AccommodationDates;
  selectedGuests: Record<string, string>;
  dispatch: Dispatch<RoomPlanAction>;
}) {
  const headingId = useId();
  const newRoomId = useRef<string>(undefined);
  const people = trip.people ?? EMPTY_TRIP_PEOPLE;
  const activePeople = useMemo(
    () => people.filter((person) => !person.archived),
    [people],
  );
  const names = useMemo(
    () => new Map(people.map((person) => [person.id, person.name])),
    [people],
  );

  const addRoom = useCallback(() => {
    const roomId = id();
    newRoomId.current = roomId;
    dispatch({ type: 'room.add', roomId });
  }, [dispatch]);

  return (
    <Flex asChild direction="column" gap="3" my="3">
      <section aria-labelledby={headingId}>
        <Heading as="h2" size="4" id={headingId}>
          Room plan
        </Heading>
        {rooms.length > 0 && (
          <Flex gap="2" align="center" wrap="wrap">
            <TripPeopleDialog trip={trip} />
            {activePeople.length === 0 && (
              <Text size="2" color="gray">
                Add someone in People to assign them a room.
              </Text>
            )}
          </Flex>
        )}
        {rooms.map((room, index) => (
          <RoomFields
            key={room.id}
            room={room}
            label={roomName(room, index)}
            names={names}
            activePeople={activePeople}
            dates={dates}
            selectedGuest={selectedGuests[room.id] ?? ''}
            newRoomId={newRoomId}
            dispatch={dispatch}
          />
        ))}
        <Flex>
          <Button
            type="button"
            variant="soft"
            disabled={rooms.length >= 100}
            onClick={addRoom}
          >
            Add room
          </Button>
        </Flex>
      </section>
    </Flex>
  );
}

const RoomFields = memo(function RoomFields({
  room,
  label,
  names,
  activePeople,
  dates,
  selectedGuest,
  newRoomId,
  dispatch,
}: {
  room: AccommodationRoom;
  label: string;
  names: Map<string, string>;
  activePeople: TripPerson[];
  dates?: AccommodationDates;
  selectedGuest: string;
  newRoomId: RefObject<string | undefined>;
  dispatch: Dispatch<RoomPlanAction>;
}) {
  const roomNameId = useId();
  const roomCapacityId = useId();
  const guestSelectId = useId();
  const roomId = room.id;
  const focusNewRoom = useCallback(
    (input: HTMLInputElement | null) => {
      if (input && newRoomId.current === roomId) {
        newRoomId.current = undefined;
        input.focus();
      }
    },
    [newRoomId, roomId],
  );
  const changeName = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      dispatch({
        type: 'room.update',
        roomId,
        fields: { name: event.currentTarget.value },
      });
    },
    [dispatch, roomId],
  );
  const changeCapacity = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      const input = event.currentTarget;
      dispatch({
        type: 'room.update',
        roomId,
        fields: { capacity: input.value === '' ? null : input.valueAsNumber },
      });
    },
    [dispatch, roomId],
  );
  const removeRoom = useCallback(() => {
    dispatch({ type: 'room.remove', roomId });
  }, [dispatch, roomId]);
  const selectGuest = useCallback(
    (event: ChangeEvent<HTMLSelectElement>) => {
      dispatch({
        type: 'guest.select',
        roomId,
        personId: event.currentTarget.value,
      });
    },
    [dispatch, roomId],
  );
  const addGuest = useCallback(() => {
    dispatch({
      type: 'guest.add',
      roomId,
      assignment: { id: id(), personId: selectedGuest },
    });
  }, [dispatch, roomId, selectedGuest]);

  return (
    <fieldset className={s.room}>
      <Text asChild size="2" weight="medium">
        <legend>{label}</legend>
      </Text>
      <Flex direction="column" gap="3">
        <Flex gap="3" direction={{ initial: 'column', xs: 'row' }}>
          <Flex direction="column" gap="1" flexGrow="1">
            <Text as="label" htmlFor={roomNameId} size="2">
              Room name
            </Text>
            <TextField.Root
              id={roomNameId}
              ref={focusNewRoom}
              maxLength={120}
              value={room.name ?? ''}
              onChange={changeName}
            />
          </Flex>
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={roomCapacityId} size="2">
              Capacity
            </Text>
            <TextField.Root
              id={roomCapacityId}
              type="number"
              min={1}
              max={10000}
              value={room.capacity ?? ''}
              onChange={changeCapacity}
            />
          </Flex>
        </Flex>
        {room.assignments.map((assignment) => (
          <AssignmentFields
            key={assignment.id}
            roomId={roomId}
            assignment={assignment}
            name={names.get(assignment.personId) ?? 'Guest'}
            dates={dates}
            dispatch={dispatch}
          />
        ))}
        {activePeople.length > 0 && (
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={guestSelectId} size="2">
              Guest to add
            </Text>
            <Flex align="center" gap="2" wrap="wrap">
              <select
                id={guestSelectId}
                className={s.guestSelect}
                value={selectedGuest}
                onChange={selectGuest}
              >
                <option value="">Choose a person</option>
                {activePeople.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                variant="soft"
                disabled={
                  !activePeople.some((person) => person.id === selectedGuest) ||
                  room.assignments.length >= 500
                }
                onClick={addGuest}
              >
                Add guest
              </Button>
            </Flex>
          </Flex>
        )}
        <Flex justify="end">
          <Button
            type="button"
            variant="ghost"
            color="red"
            onClick={removeRoom}
          >
            Remove room
          </Button>
        </Flex>
      </Flex>
    </fieldset>
  );
});

const AssignmentFields = memo(function AssignmentFields({
  roomId,
  assignment,
  name,
  dates,
  dispatch,
}: {
  roomId: string;
  assignment: RoomAssignment;
  name: string;
  dates?: AccommodationDates;
  dispatch: Dispatch<RoomPlanAction>;
}) {
  const arrivalId = useId();
  const departureId = useId();
  const dateFieldsId = useId();
  const assignmentId = assignment.id;
  const partialStay = assignment.checkIn != null || assignment.checkOut != null;
  const toggleDates = useCallback(() => {
    dispatch({
      type: 'guest.update',
      roomId,
      assignmentId,
      dates: partialStay
        ? { checkIn: undefined, checkOut: undefined }
        : {
            checkIn: dates?.checkIn.toString() ?? '',
            checkOut: dates?.checkOut.toString() ?? '',
          },
    });
  }, [dispatch, roomId, assignmentId, partialStay, dates]);
  const removeAssignment = useCallback(() => {
    dispatch({ type: 'guest.remove', roomId, assignmentId });
  }, [dispatch, roomId, assignmentId]);
  const changeArrival = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      dispatch({
        type: 'guest.update',
        roomId,
        assignmentId,
        dates: { checkIn: event.currentTarget.value },
      });
    },
    [dispatch, roomId, assignmentId],
  );
  const changeDeparture = useCallback(
    (event: ChangeEvent<HTMLInputElement>) => {
      dispatch({
        type: 'guest.update',
        roomId,
        assignmentId,
        dates: { checkOut: event.currentTarget.value },
      });
    },
    [dispatch, roomId, assignmentId],
  );

  return (
    <Flex direction="column" gap="2" className={s.guest}>
      <Flex align="center" justify="between" gap="2" wrap="wrap">
        <Text weight="medium" size="2">
          {name}
        </Text>
        <Flex gap="3" wrap="wrap">
          <Button
            type="button"
            variant="ghost"
            aria-expanded={partialStay}
            aria-controls={partialStay ? dateFieldsId : undefined}
            onClick={toggleDates}
          >
            {partialStay ? 'Use full stay' : 'Set guest dates'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            color="red"
            aria-label={`Remove ${name}`}
            onClick={removeAssignment}
          >
            Remove
          </Button>
        </Flex>
      </Flex>
      {partialStay ? (
        <Flex
          id={dateFieldsId}
          gap="3"
          direction={{ initial: 'column', xs: 'row' }}
        >
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={arrivalId} size="2">
              {name} check-in
            </Text>
            <TextField.Root
              id={arrivalId}
              type="date"
              required
              min={dates?.checkIn.toString()}
              max={dates?.checkOut.subtract({ days: 1 }).toString()}
              value={assignment.checkIn ?? ''}
              onChange={changeArrival}
            />
          </Flex>
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={departureId} size="2">
              {name} checkout
            </Text>
            <TextField.Root
              id={departureId}
              type="date"
              required
              min={dates?.checkIn.add({ days: 1 }).toString()}
              max={dates?.checkOut.toString()}
              value={assignment.checkOut ?? ''}
              onChange={changeDeparture}
            />
          </Flex>
        </Flex>
      ) : (
        <Text size="2" color="gray">
          Full stay
        </Text>
      )}
    </Flex>
  );
});
