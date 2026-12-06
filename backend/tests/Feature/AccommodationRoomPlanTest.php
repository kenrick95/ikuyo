<?php

namespace Tests\Feature;

use App\Models\Trip;
use App\Models\User;
use App\Services\TripPeopleService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class AccommodationRoomPlanTest extends TestCase
{
    use RefreshDatabase;

    private function trip(int $sharingLevel = 0): Trip
    {
        $owner = $this->account();
        $trip = Trip::create([
            'id' => (string) Str::uuid(), 'title' => 'Trip', 'region' => 'US',
            'currency' => 'USD', 'origin_currency' => 'USD', 'timezone' => 'America/New_York',
            'timestamp_start_ms' => 1, 'timestamp_end_ms' => 2, 'sharing_level' => $sharingLevel,
        ]);
        $this->attach($trip, $owner, 0);
        $this->actingAs($owner);

        return $trip;
    }

    private function account(): User
    {
        return User::factory()->create();
    }

    private function attach(Trip $trip, User $user, int $role): void
    {
        $trip->users()->attach($user->id, [
            'id' => (string) Str::uuid(), 'role' => $role, 'created_at_ms' => 1, 'updated_at_ms' => 1,
        ]);
    }

    private function guest(Trip $trip, string $name): string
    {
        return app(TripPeopleService::class)->person($trip, null, $name, isParticipant: false);
    }

    private function accommodation(): array
    {
        return [
            'name' => 'Cabin',
            // Check-in is dated March 7 locally. The stay crosses the DST change.
            'timestampCheckIn' => CarbonImmutable::parse('2026-03-08T01:00:00Z')->getTimestampMs(),
            'timestampCheckOut' => CarbonImmutable::parse('2026-03-10T15:00:00Z')->getTimestampMs(),
            'timeZoneCheckIn' => 'America/New_York',
        ];
    }

    public function test_partial_stays_can_share_capacity_on_different_nights_and_a_guest_can_switch_rooms(): void
    {
        $trip = $this->trip();
        $maya = $this->guest($trip, 'Maya');
        $sam = $this->guest($trip, 'Sam');
        $rooms = [
            ['id' => 'loft', 'name' => 'Loft', 'capacity' => 1, 'assignments' => [
                ['id' => 'first', 'personId' => $maya, 'checkIn' => '2026-03-07', 'checkOut' => '2026-03-09'],
                ['id' => 'second', 'personId' => $sam, 'checkIn' => '2026-03-09', 'checkOut' => '2026-03-10'],
            ]],
            ['id' => 'twin', 'name' => 'Twin', 'assignments' => [
                ['id' => 'third', 'personId' => $maya, 'checkIn' => '2026-03-09', 'checkOut' => '2026-03-10'],
            ]],
        ];
        $id = $this->postJson("/api/trips/$trip->id/accommodations", [...$this->accommodation(), 'roomPlan' => $rooms])
            ->assertCreated()->assertJsonPath('room_plan', $rooms)->json('id');

        $this->putJson("/api/accommodations/$id", ['notes' => 'Bring towels'])
            ->assertOk()->assertJsonPath('room_plan', $rooms);
        $this->getJson("/api/trips/$trip->id")->assertOk()->assertJsonPath('accommodation.0.room_plan', $rooms);

        $copyId = $this->postJson("/api/trips/$trip->id/duplicate", [
            'title' => 'Copy', 'startDateMs' => 1, 'endDateMs' => 2, 'includeAccommodations' => true,
        ])->assertCreated()->json('id');
        $this->getJson("/api/trips/$copyId")->assertOk()->assertJsonPath(
            'accommodation.0.room_plan',
            array_map(fn (array $room): array => [...$room, 'assignments' => []], $rooms),
        );

        $this->putJson("/api/trips/$trip->id/accommodations/$id", ['roomPlan' => []])
            ->assertOk()->assertJsonPath('room_plan', []);
    }

    public function test_conflicts_and_invalid_date_changes_leave_the_saved_plan_intact(): void
    {
        $otherTrip = $this->trip();
        $outsider = $this->guest($otherTrip, 'Outsider');
        $trip = $this->trip();
        $maya = $this->guest($trip, 'Maya');
        $sam = $this->guest($trip, 'Sam');
        $wholeStay = ['id' => 'first', 'personId' => $maya];
        $partialStay = ['id' => 'second', 'personId' => $sam, 'checkIn' => '2026-03-08', 'checkOut' => '2026-03-10'];
        $room = ['id' => 'loft', 'name' => 'Loft', 'capacity' => 1, 'assignments' => [$partialStay]];
        $id = $this->postJson("/api/trips/$trip->id/accommodations", [...$this->accommodation(), 'roomPlan' => [$room]])
            ->assertCreated()->json('id');

        $this->putJson("/api/accommodations/$id", ['roomPlan' => [[...$room, 'assignments' => [$wholeStay, $partialStay]]]])
            ->assertUnprocessable()->assertJsonPath('message', 'Loft exceeds capacity on 2026-03-08.');
        $this->putJson("/api/accommodations/$id", ['roomPlan' => [
            $room,
            ['id' => 'twin', 'name' => 'Twin', 'assignments' => [[...$wholeStay, 'personId' => $sam]]],
        ]])->assertUnprocessable()->assertJsonPath('message', 'A guest can only have one room on the same night in this accommodation.');
        $this->putJson("/api/accommodations/$id", ['roomPlan' => [[...$room, 'assignments' => [[...$wholeStay, 'personId' => $outsider]]]]])
            ->assertUnprocessable()->assertJsonPath('message', 'Every room guest must belong to this trip.');
        $this->putJson("/api/accommodations/$id", ['timestampCheckOut' => CarbonImmutable::parse('2026-03-09T15:00:00Z')->getTimestampMs()])
            ->assertUnprocessable()->assertJsonValidationErrors('roomPlan');
        $this->getJson("/api/trips/$trip->id")->assertOk()
            ->assertJsonPath('accommodation.0.room_plan', [$room])
            ->assertJsonPath('accommodation.0.check_out_ms', $this->accommodation()['timestampCheckOut']);
    }

    public function test_shared_viewers_can_see_assignments_even_when_expenses_are_hidden_and_public_links_omit_them(): void
    {
        $trip = $this->trip(2);
        $trip->update(['public_show_expenses' => false, 'viewer_show_expenses' => false]);
        $viewer = $this->account();
        $this->attach($trip, $viewer, 2);
        $maya = $this->guest($trip, 'Maya');
        $this->guest($trip, 'Payer only');
        $rooms = [['id' => 'loft', 'name' => 'Loft', 'assignments' => [['id' => 'first', 'personId' => $maya]]]];
        $id = $this->postJson("/api/trips/$trip->id/accommodations", [...$this->accommodation(), 'roomPlan' => $rooms])
            ->assertCreated()->json('id');

        $this->actingAs($viewer)->getJson("/api/trips/$trip->id")->assertOk()
            ->assertJsonPath('accommodation.0.room_plan', $rooms)->assertJsonPath('people.0.id', $maya)
            ->assertJsonCount(1, 'people');
        $this->getJson("/api/trips/$trip->id/accommodations")->assertOk()->assertJsonPath('0.room_plan', $rooms);
        $this->putJson("/api/accommodations/$id", ['roomPlan' => []])->assertForbidden();

        $this->actingAs($this->account())->getJson("/api/trips/$trip->id")->assertOk()
            ->assertJsonMissingPath('accommodation.0.room_plan')->assertJsonPath('people', []);
        $this->getJson("/api/trips/$trip->id/accommodations")->assertOk()->assertJsonMissingPath('0.room_plan');
    }
}
