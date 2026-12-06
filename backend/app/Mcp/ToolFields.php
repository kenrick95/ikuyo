<?php

namespace App\Mcp;

use DateTimeImmutable;
use DateTimeZone;
use Exception;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;

class ToolFields
{
    /**
     * @param  array<string, mixed>  $input
     * @param  array<array-key, mixed>  $existing
     * @return array<string, mixed>
     */
    public function trip(array $input, array $existing = []): array
    {
        $data = Arr::except($input, ['startDate', 'endDate']);
        if ($existing === [] || array_intersect_key($input, array_flip(['startDate', 'endDate', 'timeZone']))) {
            $data += $this->dates($input, $existing['timeZone'] ?? $input['timeZone'], $existing['timestampStart'] ?? null, $existing['timestampEnd'] ?? null);
        }
        if ($existing === []) {
            $data += ['originRegion' => $input['region'], 'originCurrency' => $input['currency'], 'originTimeZone' => $input['timeZone']];
        }

        foreach (['region', 'currency', 'originRegion', 'originCurrency'] as $field) {
            if (isset($data[$field])) {
                $data[$field] = strtoupper($data[$field]);
            }
        }

        return $data;
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function destination(array $input): array
    {
        $zone = $input['timeZone'];
        abort_unless(in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true), 422, 'Use a valid IANA time zone.');
        $value = $input['startsAt'];
        abort_unless(preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/Di', $value), 422, 'Use an ISO date and time with a UTC offset for the destination start.');
        try {
            $date = new DateTimeImmutable($value);
        } catch (Exception) {
            abort(422, 'Use a valid destination start date and time.');
        }
        abort_unless(DateTimeImmutable::getLastErrors() === false, 422, 'Use a valid destination start date and time.');
        $local = $date->setTimezone(new DateTimeZone($zone));

        return [
            ...Arr::only($input, ['id', 'name', 'timeZone']),
            'region' => strtoupper($input['region']),
            'currency' => strtoupper($input['currency']),
            'startsOn' => $local->format('Y-m-d'),
            'startsAtTime' => $local->format('H:i'),
            'startOffset' => $local->format('P'),
            'startsAtMs' => (int) $date->format('Uv'),
        ];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function member(array $input): array
    {
        $input['email'] = strtolower(trim($input['email']));
        $input['role'] = $input['role'] === 'editor' ? 1 : 2;

        return $input;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<array-key, mixed>  $trip
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    public function content(string $entity, array $input, array $trip, array $existing): array
    {
        return match ($entity) {
            'activity' => $this->activity($input, $existing),
            'accommodation' => $this->accommodation($input, $trip, $existing),
            'day-plan' => $this->dayPlan($input, $trip, $existing),
            'expense' => $this->expense($input, $trip, $existing),
            default => abort(404, 'Unknown itinerary item.'),
        };
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    public function task(array $input, array $existing = [], int $index = 0): array
    {
        $data = Arr::only($input, ['title', 'description', 'status', 'dueAt']);
        $this->epoch($data, 'dueAt');
        if (isset($input['done'])) {
            $data['status'] = $input['done'] ? 2 : 0;
        }
        if ($existing === []) {
            $data += ['index' => $index, 'status' => 0];
        }
        if (isset($data['status'])) {
            abort_unless(in_array($data['status'], [0, 1, 2, 3, 4], true), 422, 'Task status is out of range.');
            $data['completedAt'] = $data['status'] === 2 ? ($existing['completed_at_ms'] ?? now()->getTimestampMs()) : null;
        }

        return $data;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    private function activity(array $input, array $existing): array
    {
        $this->applyPlace($input, 'location');
        $this->coordinates($input, 'locationDestination');
        $data = Arr::except($input, ['type', 'isIdea']);
        $this->epoch($data, 'timestampStart');
        $this->epoch($data, 'timestampEnd');
        $flags = (int) ($existing['flags'] ?? 0);
        if (isset($input['type'])) {
            $flags = ($flags & ~12) | match ($input['type']) {
                'flight' => 4,
                'train' => 8,
                default => 0,
            };
        }
        if (isset($input['isIdea'])) {
            $flags = ($flags & ~2) | ($input['isIdea'] ? 2 : 0);
        }
        if ($existing === [] || isset($input['type']) || isset($input['isIdea'])) {
            $data['flags'] = $flags;
        }
        $start = array_key_exists('timestampStart', $data) ? $data['timestampStart'] : ($existing['timestamp_start_ms'] ?? null);
        $end = array_key_exists('timestampEnd', $data) ? $data['timestampEnd'] : ($existing['timestamp_end_ms'] ?? null);
        abort_if($start !== null && $end !== null && $end < $start, 422, 'Activity end must follow its start.');
        abort_if(($flags & 2) && ($start !== null || $end !== null), 422, 'An idea must be unscheduled.');

        return $existing === [] ? $data + ['description' => '', 'location' => '', 'locationDestination' => ''] : $data;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<array-key, mixed>  $trip
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    private function accommodation(array $input, array $trip, array $existing): array
    {
        $this->applyPlace($input, 'address');
        $data = Arr::except($input, ['checkIn', 'checkOut']);
        foreach (['checkIn' => 'timestampCheckIn', 'checkOut' => 'timestampCheckOut'] as $from => $to) {
            if (array_key_exists($from, $input)) {
                $this->epoch($input, $from);
                abort_if($input[$from] === null, 422, 'Accommodation dates cannot be cleared.');
                $data[$to] = $input[$from];
            }
        }
        if ($existing === []) {
            $data += [
                'timestampCheckIn' => $trip['timestampStart'], 'timestampCheckOut' => $trip['timestampEnd'],
                'timeZoneCheckIn' => $trip['timeZone'], 'timeZoneCheckOut' => $trip['timeZone'],
                'address' => '', 'phoneNumber' => '', 'notes' => '',
            ];
        }
        abort_if(($data['timestampCheckOut'] ?? $existing['check_out_ms']) <= ($data['timestampCheckIn'] ?? $existing['check_in_ms']), 422, 'Check-out must be after check-in.');

        return $data;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<array-key, mixed>  $trip
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    private function dayPlan(array $input, array $trip, array $existing): array
    {
        $data = Arr::except($input, ['startDate', 'endDate', 'timeZone']);
        if ($existing === [] || array_intersect_key($input, array_flip(['startDate', 'endDate', 'timeZone']))) {
            $oldZone = $existing['timezone_start'] ?? $trip['timeZone'];
            $zone = $input['timeZone'] ?? $oldZone;
            $data += $this->dates($input + ['timeZone' => $zone], $oldZone, $existing['timestamp_start_ms'] ?? null, $existing['timestamp_end_ms'] ?? null);
            $data += ['timeZoneStart' => $zone, 'timeZoneEnd' => $zone];
        }

        return $existing === [] ? $data + ['notes' => ''] : $data;
    }

    /**
     * @param  array<string, mixed>  $input
     * @param  array<array-key, mixed>  $trip
     * @param  array<string, mixed>  $existing
     * @return array<string, mixed>
     */
    private function expense(array $input, array $trip, array $existing): array
    {
        $this->epoch($input, 'timestampIncurred');
        if (array_key_exists('timestampIncurred', $input) && $input['timestampIncurred'] === null) {
            unset($input['timestampIncurred']);
        }
        if (isset($input['currency'])) {
            $input['currency'] = strtoupper($input['currency']);
        }
        if ($existing === []) {
            $input += ['currency' => $trip['currency'], 'description' => '', 'timestampIncurred' => now()->getTimestampMs()];
            $input['ledger'] = ($input['ledger'] ?? []) + ['paidBy' => 'me', 'method' => null, 'shares' => []];
        }
        if (isset($input['ledger'])) {
            if (isset($input['ledger']['refundOf'])) {
                $input['ledger'] += ['kind' => 'refund'];
                abort_unless($input['ledger']['kind'] === 'refund', 422, 'Use kind refund when linking an original expense.');
            }
            if (($existing['ledger']['kind'] ?? null) === 'refund' && ($input['ledger']['kind'] ?? 'refund') === 'refund') {
                $input['ledger'] += Arr::only($existing['ledger'], ['kind', 'refundOf']);
            }
        }
        abort_if(isset($input['currencyConversionFactor']) !== isset($input['amountInOriginCurrency']), 422, 'Supply both expense conversion values.');
        if ($existing === [] && ! isset($input['currencyConversionFactor']) && $input['currency'] === $trip['originCurrency']) {
            $input += ['currencyConversionFactor' => 1, 'amountInOriginCurrency' => $input['amount']];
        }

        return $input;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function applyPlace(array &$data, string $labelKey): void
    {
        $place = $data['place'] ?? null;
        unset($data['place']);
        if ($place !== null) {
            abort_if(array_key_exists('locationLat', $data) || array_key_exists('locationLng', $data), 422, 'Use either place or manual coordinates.');
            $data += [$labelKey => $place['label'], 'locationLat' => $place['latitude'], 'locationLng' => $place['longitude']];
            $data['locationZoom'] = $place['zoom'] ?? $data['locationZoom'] ?? null;
        }
        $this->coordinates($data, 'location');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function coordinates(array $data, string $prefix): void
    {
        $lat = $data[$prefix . 'Lat'] ?? null;
        $lng = $data[$prefix . 'Lng'] ?? null;
        abort_if(array_key_exists($prefix . 'Lat', $data) !== array_key_exists($prefix . 'Lng', $data)
            || ($lat === null) !== ($lng === null), 422, 'Supply latitude and longitude together.');
        abort_if($lat !== null && (! is_numeric($lat) || ! is_numeric($lng) || abs((float) $lat) > 90 || abs((float) $lng) > 180), 422, 'Coordinates are out of range.');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    private function epoch(array &$data, string $key): void
    {
        $value = $data[$key] ?? null;
        if ($value === null || is_int($value)) {
            return;
        }
        if (is_float($value) && is_finite($value) && floor($value) === $value && abs($value) < PHP_INT_MAX) {
            $data[$key] = (int) $value;

            return;
        }
        abort_unless(is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/iD', $value), 422, "Invalid {$key}. Use ISO-8601 with a time zone or epoch milliseconds.");
        try {
            $data[$key] = (int) (new DateTimeImmutable($value))->format('Uv');
        } catch (Exception) {
            abort(422, "Invalid {$key}.");
        }
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array{timestampStart:int, timestampEnd:int}
     */
    private function dates(array $input, string $oldZone, ?int $start, ?int $end): array
    {
        $startDate = $input['startDate'] ?? ($start === null ? null : Carbon::createFromTimestampMs($start, $oldZone)->toDateString());
        $endDate = $input['endDate'] ?? ($end === null ? null : Carbon::createFromTimestampMs($end, $oldZone)->subDay()->toDateString());
        $zone = $input['timeZone'] ?? $oldZone;
        abort_unless(in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true), 422, 'Use a valid IANA time zone.');

        $bounds = [];
        foreach (['timestampStart' => $startDate, 'timestampEnd' => $endDate] as $key => $date) {
            $day = is_string($date) ? DateTimeImmutable::createFromFormat('!Y-m-d', $date, new DateTimeZone($zone)) : false;
            abort_unless($day !== false && $day->format('Y-m-d') === $date, 422, 'Use YYYY-MM-DD for trip dates.');
            $bounds[$key] = (int) ($key === 'timestampEnd' ? $day->modify('+1 day') : $day)->format('Uv');
        }
        abort_unless($bounds['timestampStart'] < $bounds['timestampEnd'], 422, 'Start date cannot be after end date.');

        return $bounds;
    }
}
