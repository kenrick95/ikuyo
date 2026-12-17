<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TripContentLengthTest extends TestCase
{
    use RefreshDatabase;

    public function test_day_plan_name_has_the_same_character_limit_on_create_and_both_update_routes(): void
    {
        $trip = $this->createTrip();
        $collection = "/api/trips/{$trip}/macroplans";
        $name = str_repeat('🌏', 255);
        $notes = rtrim(str_repeat("Visit a temple.\n", 40));
        $dates = ['timestampStart' => 1000, 'timestampEnd' => 2000];

        $this->postJson($collection, $dates + ['name' => $name . '!', 'notes' => $notes])
            ->assertUnprocessable()->assertJsonValidationErrors('name');
        $this->assertDatabaseCount('macro_plans', 0);

        $id = $this->postJson($collection, $dates + ['name' => $name, 'notes' => $notes])
            ->assertCreated()->assertJsonPath('name', $name)->assertJsonPath('notes', $notes)->json('id');
        foreach (["{$collection}/{$id}", "/api/macroplans/{$id}"] as $url) {
            $this->putJson($url, ['name' => $name . '!'])
                ->assertUnprocessable()->assertJsonValidationErrors('name');
            $this->putJson($url, ['notes' => $notes . ' Return to the hotel.'])
                ->assertOk()->assertJsonPath('name', $name);
        }
    }

    public function test_other_content_rejects_values_that_do_not_fit_the_database(): void
    {
        $trip = $this->createTrip();

        $activities = "/api/trips/{$trip}/activities";
        $this->postJson($activities, ['title' => str_repeat('a', 256), 'location' => ''])
            ->assertUnprocessable()->assertJsonValidationErrors('title');
        $activity = $this->postJson($activities, ['title' => 'Museum', 'location' => ''])
            ->assertCreated()->json('id');
        $this->putJson("/api/activities/{$activity}", [
            'planning_status' => str_repeat('a', 17),
            'macro_plan_id' => str_repeat('a', 41),
        ])->assertUnprocessable()->assertJsonValidationErrors(['planning_status', 'macro_plan_id']);
        $this->putJson("/api/activities/{$activity}", ['title' => str_repeat('a', 256)])
            ->assertUnprocessable()->assertJsonValidationErrors('title');
        $this->assertDatabaseHas('activities', ['id' => $activity, 'title' => 'Museum']);

        $accommodations = "/api/trips/{$trip}/accommodations";
        $hotel = [
            'name' => 'Hotel',
            'timestampCheckIn' => 1000,
            'timestampCheckOut' => 2000,
        ];
        $this->postJson($accommodations, $hotel + ['address' => str_repeat('a', 513)])
            ->assertUnprocessable()->assertJsonValidationErrors('address');
        $lodging = $this->postJson($accommodations, $hotel + ['address' => str_repeat('a', 512)])
            ->assertCreated()->json('id');
        $this->putJson("/api/accommodations/{$lodging}", ['phoneNumber' => str_repeat('1', 65)])
            ->assertUnprocessable()->assertJsonValidationErrors('phone_number');

        $this->postJson("/api/trips/{$trip}/macroplans", [
            'name' => 'Sightseeing',
            'notes' => str_repeat('🌏', 16384),
            'timestampStart' => 1000,
            'timestampEnd' => 2000,
        ])->assertUnprocessable()->assertJsonValidationErrors('notes');
    }

    public function test_expense_description_must_fit_the_utf8_byte_limit(): void
    {
        $trip = $this->createTrip();
        $expenses = "/api/trips/{$trip}/expenses";
        $expense = ['title' => 'Tickets', 'amount' => 1000, 'currency' => 'INR', 'timestampIncurred' => 1000];
        $oversized = str_repeat('🌏', 16384);
        $this->postJson($expenses, $expense + ['description' => $oversized])
            ->assertUnprocessable()->assertJsonValidationErrors('description');
        $id = $this->postJson($expenses, $expense + ['description' => 'Museum tickets'])
            ->assertCreated()->json('id');
        $this->putJson("/api/expenses/{$id}", ['description' => $oversized])
            ->assertUnprocessable()->assertJsonValidationErrors('description');
        $this->assertDatabaseHas('expenses', ['id' => $id, 'description' => 'Museum tickets']);
    }

    public function test_task_descriptions_and_comments_must_fit_the_utf8_byte_limit(): void
    {
        $trip = $this->createTrip();
        $lists = "/api/trips/{$trip}/task-lists";
        $list = $this->postJson($lists, ['title' => 'To do', 'index' => 0, 'status' => 0])
            ->assertCreated()->json('id');
        $task = ['title' => 'Book tickets', 'index' => 0, 'status' => 0];
        $comment = ['objectType' => 0, 'objectId' => $trip];
        $comments = "/api/trips/{$trip}/comment-groups";
        $valid = str_repeat('🌏', 16383) . 'abc';
        $oversized = $valid . 'd';

        foreach (["{$lists}/{$list}/tasks", "/api/task-lists/{$list}/tasks"] as $tasks) {
            $this->postJson($tasks, $task + ['description' => $oversized])
                ->assertUnprocessable()->assertJsonValidationErrors('description');
        }
        $taskId = $this->postJson("{$lists}/{$list}/tasks", $task + ['description' => $valid])
            ->assertCreated()->json('id');
        $this->putJson("/api/tasks/{$taskId}", ['description' => $oversized])
            ->assertUnprocessable()->assertJsonValidationErrors('description');
        $this->assertDatabaseHas('tasks', ['id' => $taskId, 'description' => $valid]);

        $this->postJson($comments, $comment + ['content' => $oversized])
            ->assertUnprocessable()->assertJsonValidationErrors('content');
        $this->assertDatabaseCount('comment_groups', 0);
        $stored = $this->postJson($comments, $comment + ['content' => $valid])->assertCreated();
        $commentId = $stored->json('id');
        $groupId = $stored->json('comment_group_id');
        foreach (["{$comments}/{$groupId}/comments/{$commentId}", "/api/comments/{$commentId}"] as $url) {
            $this->putJson($url, ['content' => $oversized])
                ->assertUnprocessable()->assertJsonValidationErrors('content');
        }
        $this->assertDatabaseHas('comments', ['id' => $commentId, 'content' => $valid]);
    }

    private function createTrip(): string
    {
        return $this->actingAs(User::factory()->create())->postJson('/api/trips', [
            'title' => 'Trip',
            'timestampStart' => 1000,
            'timestampEnd' => 2000,
            'timeZone' => 'Asia/Kolkata',
            'region' => 'IN',
            'currency' => 'INR',
            'originCurrency' => 'INR',
        ])->assertCreated()->json('id');
    }
}
