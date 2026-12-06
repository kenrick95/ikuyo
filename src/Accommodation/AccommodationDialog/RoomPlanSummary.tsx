import { HomeIcon } from '@radix-ui/react-icons';
import { Flex, Heading, Text } from '@radix-ui/themes';
import { useId, useMemo } from 'react';
import type { TripPerson } from '../../Trip/people/types';
import s from '../RoomPlan.module.css';
import {
  type AccommodationDates,
  type AccommodationRoom,
  roomName,
} from '../roomPlan';

const dateFormat = { month: 'short', day: 'numeric' } as const;

function formatNights(first: Temporal.PlainDate, last: Temporal.PlainDate) {
  if (first.equals(last)) return first.toLocaleString(undefined, dateFormat);
  const options =
    first.year === last.year
      ? dateFormat
      : { ...dateFormat, year: 'numeric' as const };
  return `${first.toLocaleString(undefined, options)} – ${last.toLocaleString(undefined, options)}`;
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
  const headingId = useId();
  const checkIn = dates.checkIn.toString();
  const checkout = dates.checkOut.toString();
  const names = useMemo(
    () => new Map(people.map((person) => [person.id, person.name])),
    [people],
  );
  const { nights, nightRange, plans } = useMemo(() => {
    const firstNight = Temporal.PlainDate.from(checkIn);
    const departure = Temporal.PlainDate.from(checkout);
    const nights = firstNight.until(departure).days;
    return {
      nights,
      nightRange:
        nights > 0
          ? formatNights(firstNight, departure.subtract({ days: 1 }))
          : '',
      plans: rooms.map((room, index) => ({
        id: room.id,
        label: roomName(room, index),
        capacity: room.capacity,
        guests: Array.from(
          Map.groupBy(room.assignments, (assignment) => assignment.personId),
          ([personId, assignments]) => ({
            personId,
            stays: assignments
              .map((assignment) => {
                const arrival = assignment.checkIn
                  ? Temporal.PlainDate.from(assignment.checkIn)
                  : firstNight;
                const end = assignment.checkOut
                  ? Temporal.PlainDate.from(assignment.checkOut)
                  : departure;
                const offset = firstNight.until(arrival).days;
                const length = arrival.until(end).days;
                return {
                  id: assignment.id,
                  offset,
                  length,
                  label:
                    offset === 0 && length === nights
                      ? 'Full stay'
                      : formatNights(arrival, end.subtract({ days: 1 })),
                };
              })
              .sort((a, b) => a.offset - b.offset),
          }),
        ),
      })),
    };
  }, [rooms, checkIn, checkout]);
  return (
    <Flex asChild direction="column" gap="3">
      <section aria-labelledby={headingId}>
        <Flex justify="between" align="baseline" wrap="wrap" gap="1">
          <Heading as="h2" size="4" id={headingId}>
            Room plan
          </Heading>
          {nights > 0 && (
            <Text size="2" color="gray">
              {nights === 1 ? 'Night of ' : 'Nights of '}
              {nightRange}
            </Text>
          )}
        </Flex>
        {plans.map((room) => (
          <Flex
            direction="column"
            gap="2"
            key={room.id}
            className={s.roomSummary}
          >
            <Flex align="center" justify="between" gap="2" wrap="wrap">
              <Flex align="center" gap="2">
                <HomeIcon aria-hidden="true" />
                <Heading as="h3" size="3">
                  {room.label}
                </Heading>
              </Flex>
              {room.capacity != null && (
                <Text size="2" color="gray">
                  Sleeps {room.capacity}
                </Text>
              )}
            </Flex>
            {room.guests.length > 0 ? (
              <ul className={s.bookingList}>
                {room.guests.map(({ personId, stays }) => (
                  <li key={personId} className={s.booking}>
                    <Flex
                      justify="between"
                      align="baseline"
                      gap="1"
                      wrap="wrap"
                    >
                      <Text size="2" weight="medium">
                        {names.get(personId) ?? 'Guest'}
                      </Text>
                      <Text size="2" color="gray">
                        {stays.map((stay) => stay.label).join(', ')}
                      </Text>
                    </Flex>
                    {nights > 1 && (
                      <div
                        className={s.nightTrack}
                        aria-hidden="true"
                        style={
                          nights <= 14
                            ? { backgroundSize: `${100 / nights}% 100%` }
                            : undefined
                        }
                      >
                        {stays.map((stay) => (
                          <span
                            key={stay.id}
                            className={s.nightBar}
                            style={{
                              insetInlineStart: `${(100 * stay.offset) / nights}%`,
                              inlineSize: `${(100 * stay.length) / nights}%`,
                            }}
                          />
                        ))}
                      </div>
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
        ))}
      </section>
    </Flex>
  );
}
