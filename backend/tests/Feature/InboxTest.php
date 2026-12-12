<?php

namespace Tests\Feature;

use App\Models\Task;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class InboxTest extends TestCase
{
    use RefreshDatabase;

    public function test_reminders_are_opt_in_personal_and_appear_at_the_selected_time(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}/reminder";
        $this->getJson('/api/inbox')->assertUnauthorized();

        $this->actingAs($owner)->getJson($path)->assertExactJson(['leadMinutes' => null, 'dismissed' => false]);
        $this->putJson($path, ['leadMinutes' => 42])->assertUnprocessable();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['leadMinutes' => 60])->assertJsonPath('leadMinutes', 60);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $this->travel(1)->hours();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.taskId', $task->id)
            ->assertJsonPath('items.0.tripTitle', $trip->title)
            ->assertJsonPath('items.0.timeZone', $trip->timezone);

        $this->actingAs($viewer)->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['leadMinutes' => 60])->assertOk();
        $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
            'dueAt' => $task->due_at_ms, 'leadMinutes' => 60,
        ])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson($path)->assertJsonPath('dismissed', true);
        $this->putJson($path, ['leadMinutes' => 60])->assertJsonPath('dismissed', true);

        $this->actingAs($owner)->getJson('/api/inbox')->assertJsonCount(1, 'items');
        $this->putJson($path, ['leadMinutes' => null])->assertExactJson(['leadMinutes' => null, 'dismissed' => false]);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->assertDatabaseHas('tasks', ['id' => $task->id, 'status' => 0]);
    }

    public function test_rescheduling_and_stale_dismissals_use_the_current_due_date(): void
    {
        [, $task, $owner] = $this->fixture();
        $path = "/api/tasks/{$task->id}/reminder";
        $dismissPath = "/api/inbox/task-reminders/{$task->id}/dismiss";
        $original = ['dueAt' => $task->due_at_ms, 'leadMinutes' => 1440];

        $this->actingAs($owner)->putJson($path, ['leadMinutes' => 1440])->assertOk();
        $this->patchJson($dismissPath, $original)->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $newDueAt = $task->due_at_ms + 3600000;
        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $newDueAt])->assertOk();
        $this->patchJson($dismissPath, $original)->assertOk();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.dueAt', $newDueAt);

        $this->putJson($path, ['leadMinutes' => 10080])->assertJsonPath('dismissed', false);
        $this->patchJson($dismissPath, ['dueAt' => $newDueAt, 'leadMinutes' => 1440])->assertOk();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.leadMinutes', 10080);
    }

    public function test_current_visibility_and_task_state_control_reminder_eligibility(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}/reminder";
        $this->actingAs($viewer)->putJson($path, ['leadMinutes' => 1440])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(1, 'items');

        $trip->update(['viewer_show_tasks' => false]);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson($path)->assertNotFound();
        $this->putJson($path, ['leadMinutes' => 60])->assertNotFound();

        $trip->update(['viewer_show_tasks' => true, 'sharing_level' => 3]);
        $trip->users()->detach($viewer->id);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson($path)->assertNotFound();

        $this->actingAs($owner)->putJson($path, ['leadMinutes' => 1440])->assertOk();
        $this->putJson("/api/tasks/{$task->id}", ['status' => 2])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson("/api/tasks/{$task->id}", ['status' => 0, 'dueAt' => null])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson($path)->assertNotFound();
        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $task->due_at_ms])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(1, 'items');

        $trip->update(['archived_at_ms' => now()->getTimestampMs()]);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $trip->update(['archived_at_ms' => null]);
        $task->taskList->delete();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
    }

    /** @return array{Trip, Task, User} */
    private function fixture(): array
    {
        $this->travelTo(now()->startOfMinute());
        $trip = Trip::create([
            'id' => (string) Str::uuid(),
            'title' => 'Tokyo',
            'region' => 'JP',
            'currency' => 'JPY',
            'origin_currency' => 'SGD',
            'timezone' => 'Asia/Tokyo',
            'timestamp_start_ms' => now()->getTimestampMs(),
            'timestamp_end_ms' => now()->addDays(6)->getTimestampMs(),
            'sharing_level' => 0,
        ]);
        $owner = $this->member($trip, 0);
        $list = $trip->taskLists()->create(['id' => (string) Str::uuid(), 'title' => 'Before leaving', 'index' => 0, 'status' => 0]);
        $task = $list->tasks()->create([
            'id' => (string) Str::uuid(), 'title' => 'Book train tickets', 'index' => 0,
            'status' => 0, 'due_at_ms' => now()->addHours(2)->getTimestampMs(),
        ]);

        return [$trip, $task, $owner];
    }

    private function member(Trip $trip, int $role): User
    {
        $user = User::create(['id' => (string) Str::uuid(), 'handle' => 'user_' . Str::random(8)]);
        $trip->users()->attach($user->id, [
            'id' => (string) Str::uuid(), 'role' => $role, 'created_at_ms' => 1, 'updated_at_ms' => 1,
        ]);

        return $user;
    }
}
