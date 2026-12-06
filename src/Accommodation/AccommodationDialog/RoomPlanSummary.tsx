import { Button, Flex, Heading, Text, TextField } from '@radix-ui/themes';
import { useId, useState } from 'react';
import type { TripPerson } from '../../Trip/people/types';
import s from '../RoomPlan.module.css';
import type { AccommodationDates, AccommodationRoom } from '../roomPlan';

function formatDate(date: string) {
  return Temporal.PlainDate.from(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export function RoomPlanSummary({
  rooms,
  people,
  dates,
}: {
  rooms: AccommodationRoom[];
  people: TripPerson[];
  dates: AccommodationDates;
}) {
  const [filter, setFilter] = useState('');
  const filterId = useId();
  const headingId = useId();
  const firstNight = dates.checkIn.toString();
  const checkout = dates.checkOut.toString();
  const night = filter >= firstNight && filter < checkout ? filter : '';
  const names = new Map(people.map((person) => [person.id, person.name]));
  return (
    <Flex asChild direction="column" gap="3">
      <section aria-labelledby={headingId}>
        <Heading as="h2" size="4" id={headingId}>
          Room plan
        </Heading>
        {dates.checkIn.until(dates.checkOut).days > 1 && (
          <Flex align="end" wrap="wrap" gap="2">
            <Flex direction="column" gap="1">
              <Text as="label" size="2" htmlFor={filterId}>
                Filter by night
              </Text>
              <TextField.Root
                id={filterId}
                type="date"
                min={firstNight}
                max={dates.checkOut.subtract({ days: 1 }).toString()}
                value={filter}
                onChange={(event) => setFilter(event.currentTarget.value)}
              />
            </Flex>
            {filter && (
              <Button
                type="button"
                variant="soft"
                color="gray"
                onClick={() => setFilter('')}
              >
                Show all nights
              </Button>
            )}
          </Flex>
        )}
        {rooms.map((room) => {
          const assignments = night
            ? room.assignments.filter(
                (assignment) =>
                  night >= (assignment.checkIn ?? firstNight) &&
                  night < (assignment.checkOut ?? checkout),
              )
            : room.assignments;
          return (
            <Flex
              direction="column"
              gap="1"
              key={room.id}
              className={s.roomSummary}
            >
              <Flex align="baseline" justify="between" gap="2" wrap="wrap">
                <Heading as="h3" size="3">
                  {room.name}
                </Heading>
                {room.capacity != null && (
                  <Text size="2" color="gray">
                    {night
                      ? `${assignments.length} / ${room.capacity} guests`
                      : `Sleeps ${room.capacity}`}
                  </Text>
                )}
              </Flex>
              {assignments.length > 0 ? (
                <ul>
                  {assignments.map((assignment) => (
                    <li key={assignment.id}>
                      <Text size="2">
                        {names.get(assignment.personId) ?? 'Guest'}
                      </Text>
                      {!night && assignment.checkIn && assignment.checkOut && (
                        <Text size="2" color="gray">
                          {' '}
                          {formatDate(assignment.checkIn)}–
                          {formatDate(assignment.checkOut)}
                        </Text>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <Text size="2" color="gray">
                  No guests assigned
                </Text>
              )}
            </Flex>
          );
        })}
      </section>
    </Flex>
  );
}
