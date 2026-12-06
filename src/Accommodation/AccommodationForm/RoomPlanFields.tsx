import { Button, Flex, Heading, Text, TextField } from '@radix-ui/themes';
import { useId, useRef, useState } from 'react';
import { id } from '../../data/id';
import type { TripPerson } from '../../Trip/people/types';
import s from '../RoomPlan.module.css';
import type {
  AccommodationDates,
  AccommodationRoom,
  RoomAssignment,
} from '../roomPlan';

export function RoomPlanFields({
  rooms,
  people,
  dates,
  onChange,
}: {
  rooms: AccommodationRoom[];
  people: TripPerson[];
  dates?: AccommodationDates;
  onChange: (rooms: AccommodationRoom[]) => void;
}) {
  const headingId = useId();
  const newRoomId = useRef<string>(undefined);
  const assignedPeople = new Set(
    rooms.flatMap((room) => room.assignments.map((item) => item.personId)),
  );
  return (
    <Flex asChild direction="column" gap="3" my="3" align="start">
      <section aria-labelledby={headingId}>
        <Heading as="h2" size="4" id={headingId}>
          Room plan
        </Heading>
        {rooms.map((room) => (
          <RoomFields
            key={room.id}
            room={room}
            people={people}
            assignedPeople={assignedPeople}
            dates={dates}
            nameRef={(input) => {
              if (input && newRoomId.current === room.id) {
                newRoomId.current = undefined;
                input.focus();
              }
            }}
            update={(nextRoom) =>
              onChange(
                rooms.map((item) => (item.id === room.id ? nextRoom : item)),
              )
            }
            remove={() => onChange(rooms.filter((item) => item.id !== room.id))}
          />
        ))}
        <Button
          type="button"
          variant="soft"
          disabled={rooms.length >= 100}
          onClick={() => {
            const roomId = id();
            newRoomId.current = roomId;
            onChange([...rooms, { id: roomId, name: '', assignments: [] }]);
          }}
        >
          Add room
        </Button>
      </section>
    </Flex>
  );
}

function RoomFields({
  room,
  people,
  assignedPeople,
  dates,
  nameRef,
  update,
  remove,
}: {
  room: AccommodationRoom;
  people: TripPerson[];
  assignedPeople: Set<string>;
  dates?: AccommodationDates;
  nameRef: (input: HTMLInputElement | null) => void;
  update: (room: AccommodationRoom) => void;
  remove: () => void;
}) {
  const roomNameId = useId();
  const roomCapacityId = useId();
  const guestSelectId = useId();
  const [guest, setGuest] = useState('');
  const activePeople = people.filter((person) => !person.archived);
  // A second assignment for the same person requires explicit dates.
  function addGuest() {
    const assignment = assignedPeople.has(guest)
      ? { checkIn: '', checkOut: '' }
      : {};
    update({
      ...room,
      assignments: [
        ...room.assignments,
        { id: id(), personId: guest, ...assignment },
      ],
    });
    setGuest('');
  }

  return (
    <fieldset className={s.room}>
      <Text asChild size="2" weight="medium">
        <legend>{room.name.trim() || 'New room'}</legend>
      </Text>
      <Flex direction="column" gap="3">
        <Flex gap="3" direction={{ initial: 'column', xs: 'row' }}>
          <Flex direction="column" gap="1" flexGrow="1">
            <Text as="label" htmlFor={roomNameId} size="2">
              Room name (required)
            </Text>
            <TextField.Root
              id={roomNameId}
              ref={nameRef}
              required
              maxLength={120}
              pattern={'.*\\S.*'}
              value={room.name}
              onChange={(event) =>
                update({ ...room, name: event.currentTarget.value })
              }
            />
          </Flex>
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={roomCapacityId} size="2">
              Capacity (optional)
            </Text>
            <TextField.Root
              id={roomCapacityId}
              type="number"
              min={1}
              max={10000}
              value={room.capacity ?? ''}
              onChange={(event) =>
                update({
                  ...room,
                  capacity:
                    event.currentTarget.value === ''
                      ? null
                      : event.currentTarget.valueAsNumber,
                })
              }
            />
          </Flex>
        </Flex>
        {room.assignments.map((assignment) => (
          <AssignmentFields
            key={assignment.id}
            assignment={assignment}
            name={
              people.find((person) => person.id === assignment.personId)
                ?.name ?? 'Guest'
            }
            dates={dates}
            update={(next) =>
              update({
                ...room,
                assignments: room.assignments.map((item) =>
                  item.id === assignment.id ? next : item,
                ),
              })
            }
            remove={() =>
              update({
                ...room,
                assignments: room.assignments.filter(
                  (item) => item.id !== assignment.id,
                ),
              })
            }
          />
        ))}
        {activePeople.length > 0 ? (
          <Flex direction="column" gap="1">
            <Text as="label" htmlFor={guestSelectId} size="2">
              Guest to add
            </Text>
            <Flex align="center" gap="2" wrap="wrap">
              <select
                id={guestSelectId}
                className={s.guestSelect}
                value={guest}
                onChange={(event) => setGuest(event.currentTarget.value)}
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
                  !activePeople.some((person) => person.id === guest) ||
                  room.assignments.length >= 500
                }
                onClick={addGuest}
              >
                Add guest
              </Button>
            </Flex>
          </Flex>
        ) : (
          <Text size="2" color="gray">
            Add guests to the trip in Manage people first.
          </Text>
        )}
        <Flex justify="end">
          <Button type="button" variant="ghost" color="red" onClick={remove}>
            Remove room
          </Button>
        </Flex>
      </Flex>
    </fieldset>
  );
}

function AssignmentFields({
  assignment,
  name,
  dates,
  update,
  remove,
}: {
  assignment: RoomAssignment;
  name: string;
  dates?: AccommodationDates;
  update: (assignment: RoomAssignment) => void;
  remove: () => void;
}) {
  const arrivalId = useId();
  const departureId = useId();
  const partialStay = assignment.checkIn != null || assignment.checkOut != null;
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
            onClick={() =>
              update({
                ...assignment,
                checkIn: partialStay
                  ? undefined
                  : (dates?.checkIn.toString() ?? ''),
                checkOut: partialStay
                  ? undefined
                  : (dates?.checkOut.toString() ?? ''),
              })
            }
          >
            {partialStay ? 'Use full stay' : 'Set guest dates'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            color="red"
            aria-label={`Remove ${name}`}
            onClick={remove}
          >
            Remove
          </Button>
        </Flex>
      </Flex>
      {partialStay ? (
        <Flex gap="3" direction={{ initial: 'column', xs: 'row' }}>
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
              onChange={(event) =>
                update({ ...assignment, checkIn: event.currentTarget.value })
              }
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
              onChange={(event) =>
                update({ ...assignment, checkOut: event.currentTarget.value })
              }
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
}
