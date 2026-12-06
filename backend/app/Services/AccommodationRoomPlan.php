<?php

namespace App\Services;

use App\Models\Accommodation;
use App\Models\Trip;
use Carbon\CarbonImmutable;
use DateTimeZone;
use Exception;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * @phpstan-type Assignment array{id: string, personId: string, checkIn?: string|null, checkOut?: string|null}
 * @phpstan-type Room array{id: string, name?: string|null, capacity?: int|null, assignments: list<Assignment>}
 */
class AccommodationRoomPlan
{
    public static function apply(Request $request, Trip $trip, Accommodation $stay): void
    {
        if ($request->has('roomPlan')) {
            $stay->room_plan = $request->validate([
                'roomPlan' => ['present', 'array', 'list', 'max:100'],
                'roomPlan.*' => ['required', 'array:id,name,capacity,assignments'],
                'roomPlan.*.id' => ['required', 'string', 'max:40', 'distinct:strict'],
                'roomPlan.*.name' => ['nullable', 'string', 'max:120'],
                'roomPlan.*.capacity' => ['nullable', 'integer:strict', 'min:1', 'max:10000'],
                'roomPlan.*.assignments' => ['present', 'array', 'list', 'max:500'],
                'roomPlan.*.assignments.*' => ['required', 'array:id,personId,checkIn,checkOut'],
                'roomPlan.*.assignments.*.id' => ['required', 'string', 'max:40', 'distinct:strict'],
                'roomPlan.*.assignments.*.personId' => ['required', 'string', 'max:40'],
                'roomPlan.*.assignments.*.checkIn' => ['nullable', 'date_format:Y-m-d'],
                'roomPlan.*.assignments.*.checkOut' => ['nullable', 'date_format:Y-m-d'],
            ])['roomPlan'];
        }

        if (! $stay->isDirty(['room_plan', 'check_in_ms', 'check_out_ms', 'tz_check_in'])) {
            return;
        }

        $rooms = $stay->room_plan ?? [];
        $assignments = array_merge(...array_column($rooms, 'assignments'));
        if ($assignments === []) {
            return;
        }

        $personIds = array_unique(array_column($assignments, 'personId'));
        if (array_diff($personIds, $trip->people()->pluck('id')->all())) {
            self::invalid('Every room guest must belong to this trip.');
        }

        // Both dates are property-local. Checkout is the first unoccupied night.
        try {
            $stay->tz_check_in ??= $trip->timezone;
            $zone = new DateTimeZone($stay->tz_check_in);
            $arrival = CarbonImmutable::createFromTimestampMs((int) $stay->check_in_ms, $zone)->toDateString();
            $departure = CarbonImmutable::createFromTimestampMs((int) $stay->check_out_ms, $zone)->toDateString();
        } catch (Exception) {
            self::invalid('Enter valid accommodation dates and a check-in time zone.');
        }
        if ($stay->check_in_ms === null || $stay->check_out_ms === null || $arrival >= $departure) {
            self::invalid('An accommodation must span at least one night before you can assign rooms.');
        }

        $guestRanges = [];
        foreach ($rooms as $index => $room) {
            $name = $room['name'] ?? 'Room ' . ($index + 1);
            $changes = [];
            foreach ($room['assignments'] as $assignment) {
                $checkIn = $assignment['checkIn'] ?? null;
                $checkOut = $assignment['checkOut'] ?? null;
                if (($checkIn === null) !== ($checkOut === null)) {
                    self::invalid('Enter both check-in and checkout dates for a partial stay.');
                }
                $checkIn ??= $arrival;
                $checkOut ??= $departure;
                if ($checkIn < $arrival || $checkOut > $departure || $checkIn >= $checkOut) {
                    self::invalid("Guest dates in $name must span at least one night within the accommodation dates.");
                }
                $guestRanges[$assignment['personId']][] = [$checkIn, $checkOut];
                $changes[$checkIn] = ($changes[$checkIn] ?? 0) + 1;
                $changes[$checkOut] = ($changes[$checkOut] ?? 0) - 1;
            }
            if (isset($room['capacity'])) {
                ksort($changes);
                $occupancy = 0;
                foreach ($changes as $night => $change) {
                    $occupancy += $change;
                    if ($occupancy > $room['capacity']) {
                        self::invalid("$name exceeds capacity on $night.");
                    }
                }
            }
        }

        foreach ($guestRanges as $ranges) {
            sort($ranges);
            $previousDeparture = null;
            foreach ($ranges as [$checkIn, $checkOut]) {
                if ($previousDeparture !== null && $checkIn < $previousDeparture) {
                    self::invalid('A guest can only have one room on the same night in this accommodation.');
                }
                $previousDeparture = $checkOut;
            }
        }
    }

    private static function invalid(string $message): never
    {
        throw ValidationException::withMessages(['roomPlan' => $message]);
    }
}
