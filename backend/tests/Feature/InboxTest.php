<?php

namespace Tests\Feature;

use App\Models\Task;
use App\Models\Trip;
use App\Models\User;
use App\Services\TaskReminderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

class InboxTest extends TestCase
{
    use RefreshDatabase;

    public function test_reminders_are_opt_in_personal_and_appear_at_the_selected_time(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        $this->getJson('/api/inbox')->assertUnauthorized();

        $this->actingAs($owner)->getJson("/api/trips/{$trip->id}")
            ->assertJsonStructure(['taskList' => [['task' => [['reminderLeadMinutes']]]]])
            ->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', null);
        $this->putJson($path, ['reminderLeadMinutes' => 42])->assertUnprocessable();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertJsonPath('reminderLeadMinutes', 60);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $this->travel(1)->hours();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.taskId', $task->id)
            ->assertJsonPath('items.0.tripTitle', $trip->title)
            ->assertJsonPath('items.0.timeZone', $trip->timezone);

        $this->actingAs($viewer)->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertOk();
        $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
            'dueAt' => $task->due_at_ms, 'leadMinutes' => 60,
        ])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $this->actingAs($owner)->getJson('/api/inbox')->assertJsonCount(1, 'items');
        $this->putJson($path, ['reminderLeadMinutes' => null])->assertJsonPath('reminderLeadMinutes', null);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->assertDatabaseHas('tasks', ['id' => $task->id, 'status' => 0]);
    }

    public function test_personal_edits_leave_shared_fields_and_timestamps_untouched(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        DB::table('tasks')->where('id', $task->id)->update(['updated_at_ms' => 123]);
        $original = $task->fresh()->getAttributes();

        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => 0])->assertOk();
        $this->actingAs($viewer)->putJson($path, ['reminderLeadMinutes' => 60])->assertOk();
        $this->putJson($path, ['dueAt' => null, 'reminderLeadMinutes' => null])->assertForbidden();
        $this->getJson("/api/trips/{$trip->id}")->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', 60);
        $this->putJson($path, ['reminderLeadMinutes' => null])->assertOk();
        $this->actingAs($owner)->getJson("/api/trips/{$trip->id}")->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', 0);
        $this->assertSame($original, $task->fresh()->getAttributes());
    }

    public function test_rescheduling_and_stale_dismissals_use_the_current_due_date(): void
    {
        [, $task, $owner] = $this->fixture();
        $path = "/api/tasks/{$task->id}";
        $dismissPath = "/api/inbox/task-reminders/{$task->id}/dismiss";
        $original = ['dueAt' => $task->due_at_ms, 'leadMinutes' => 1440];

        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->patchJson($dismissPath, $original)->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $newDueAt = $task->due_at_ms + 3600000;
        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $newDueAt])->assertOk();
        $this->patchJson($dismissPath, $original)->assertOk();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.dueAt', $newDueAt);

        $this->putJson($path, ['reminderLeadMinutes' => 10080])->assertJsonPath('reminderLeadMinutes', 10080);
        $this->patchJson($dismissPath, ['dueAt' => $newDueAt, 'leadMinutes' => 1440])->assertOk();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.leadMinutes', 10080);
    }

    public function test_current_visibility_and_task_state_control_reminder_eligibility(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        $this->actingAs($viewer)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(1, 'items');

        $trip->update(['viewer_show_tasks' => false]);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson("/api/trips/{$trip->id}")->assertJsonCount(0, 'taskList');
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertForbidden();

        $trip->update(['viewer_show_tasks' => true, 'sharing_level' => 3]);
        $trip->users()->detach($viewer->id);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson("/api/trips/{$trip->id}")->assertOk()->assertJsonMissingPath('taskList.0.task.0.reminderLeadMinutes');
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertForbidden();

        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->putJson("/api/tasks/{$task->id}", ['status' => 2])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->putJson("/api/tasks/{$task->id}", ['status' => 0, 'dueAt' => null])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->getJson("/api/trips/{$trip->id}")->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', 1440);
        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $task->due_at_ms])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(1, 'items');

        $trip->update(['archived_at_ms' => now()->getTimestampMs()]);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $trip->update(['archived_at_ms' => null]);
        $task->taskList->delete();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
    }

    public function test_dismissed_history_survives_rescheduling_and_undo_is_personal(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        $dismissPath = "/api/inbox/task-reminders/{$task->id}/dismiss";
        $history = '/api/inbox?view=dismissed';
        $first = ['dueAt' => $task->due_at_ms, 'leadMinutes' => 1440];

        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $firstId = $this->patchJson($dismissPath, $first)->assertOk()->json('dismissalId');
        $this->patchJson($dismissPath, $first)->assertJsonPath('dismissalId', $firstId);
        $this->getJson($history)->assertJsonCount(1, 'items');

        $newDate = $task->due_at_ms + 3600000;
        $this->putJson("/api/tasks/{$task->id}", ['dueAt' => $newDate])->assertOk();
        $this->deleteJson("/api/inbox/task-reminder-dismissals/{$firstId}")->assertJsonPath('restored', false);
        $this->getJson('/api/inbox')->assertJsonPath('items.0.dueAt', $newDate);
        $secondId = $this->patchJson($dismissPath, ['dueAt' => $newDate, 'leadMinutes' => 1440])
            ->assertOk()->json('dismissalId');
        $this->getJson($history)->assertJsonPath('items.0.dismissalId', $secondId)
            ->assertJsonPath('items.1.dismissalId', $firstId)->assertJsonPath('items.1.dueAt', $task->due_at_ms);

        $undo = "/api/inbox/task-reminder-dismissals/{$secondId}";
        $this->actingAs($viewer)->deleteJson($undo)->assertJsonPath('restored', false);
        $this->getJson($history)->assertJsonCount(0, 'items');
        $this->actingAs($owner)->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->deleteJson($undo)->assertJsonPath('restored', true);
        $this->getJson('/api/inbox')->assertJsonPath('items.0.dueAt', $newDate);
        $this->getJson($history)->assertJsonCount(1, 'items')->assertJsonPath('items.0.dismissalId', $firstId);

        $thirdId = $this->patchJson($dismissPath, ['dueAt' => $newDate, 'leadMinutes' => 1440])
            ->assertOk()->json('dismissalId');
        $this->assertNotSame($secondId, $thirdId);
        $this->deleteJson($undo)->assertJsonPath('restored', false);
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->deleteJson("/api/inbox/task-reminder-dismissals/{$thirdId}")->assertOk();

        $this->putJson($path, ['reminderLeadMinutes' => null])->assertOk();
        $this->putJson("/api/tasks/{$task->id}", ['status' => 2])->assertOk();
        $trip->update(['archived_at_ms' => now()->getTimestampMs()]);
        $this->getJson($history)->assertJsonCount(1, 'items');
        $trip->users()->detach($owner->id);
        $this->getJson($history)->assertJsonCount(0, 'items');
    }

    public function test_inbox_paginates_active_and_dismissed_items_with_stable_order(): void
    {
        [, $firstTask, $owner] = $this->fixture();
        $taskList = $firstTask->taskList;
        $secondTask = $taskList->tasks()->create([
            'id' => $firstTask->id . 'a', 'title' => 'Second', 'index' => 1,
            'status' => 0, 'due_at_ms' => $firstTask->due_at_ms,
        ]);

        $this->actingAs($owner);
        foreach ([$firstTask, $secondTask] as $task) {
            $this->putJson("/api/tasks/{$task->id}", ['reminderLeadMinutes' => 1440])->assertOk();
        }
        $cursor = $this->getJson('/api/inbox?limit=1')->assertJsonPath('items.0.taskId', $firstTask->id)->json('nextCursor');
        $this->assertIsString($cursor);
        $this->getJson('/api/inbox?view=dismissed&cursor=' . $cursor)->assertUnprocessable();

        foreach ([$firstTask, $secondTask] as $index => $task) {
            $this->patchJson("/api/inbox/task-reminders/{$task->id}/dismiss", [
                'dueAt' => $task->due_at_ms, 'leadMinutes' => 1440,
            ])->assertOk();
            if ($index === 0) {
                $this->getJson('/api/inbox?limit=1&cursor=' . $cursor)
                    ->assertJsonPath('items.0.taskId', $secondTask->id)->assertJsonPath('nextCursor', null);
            }
        }
        $history = '/api/inbox?view=dismissed&limit=1';
        $cursor = $this->getJson($history)->assertJsonPath('items.0.taskId', $secondTask->id)->json('nextCursor');
        $this->assertIsString($cursor);
        $this->getJson($history . '&cursor=' . $cursor)
            ->assertJsonPath('items.0.taskId', $firstTask->id)->assertJsonPath('nextCursor', null);
    }

    public function test_task_edit_saves_a_personal_reminder_with_the_new_due_date(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        $dueAt = $task->due_at_ms;
        $task->update(['due_at_ms' => null]);

        $this->actingAs($owner)->getJson("/api/trips/{$trip->id}")
            ->assertJsonStructure(['taskList' => [['task' => [['reminderLeadMinutes']]]]])
            ->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', null);
        $this->putJson($path, ['title' => 'Updated', 'dueAt' => $dueAt, 'reminderLeadMinutes' => 1440])->assertOk();
        $this->getJson('/api/inbox')->assertJsonPath('items.0.taskTitle', 'Updated')
            ->assertJsonPath('items.0.dueAt', $dueAt);
        $this->putJson($path, ['title' => 'Invalid update', 'dueAt' => null, 'reminderLeadMinutes' => 60])
            ->assertUnprocessable()->assertJsonValidationErrors('reminderLeadMinutes');
        $this->assertDatabaseHas('tasks', ['id' => $task->id, 'title' => 'Updated', 'due_at_ms' => $dueAt]);
        $this->getJson("/api/trips/{$trip->id}")->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', 1440);

        $this->actingAs($viewer)->putJson($path, ['title' => 'Viewer edit', 'reminderLeadMinutes' => 60])->assertForbidden();
        $this->getJson("/api/trips/{$trip->id}")
            ->assertJsonStructure(['taskList' => [['task' => [['reminderLeadMinutes']]]]])
            ->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', null);
        $this->putJson($path, ['reminderLeadMinutes' => 60])->assertOk();
        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => null])->assertOk();
        $this->getJson('/api/inbox')->assertJsonCount(0, 'items');
        $this->actingAs($viewer)->getJson("/api/trips/{$trip->id}")->assertJsonPath('taskList.0.task.0.reminderLeadMinutes', 60);
    }

    public function test_task_reminders_persist_generic_entries_and_reconcile_source_updates(): void
    {
        [$trip, $task, $owner] = $this->fixture();
        $viewer = $this->member($trip, 2);
        $path = "/api/tasks/{$task->id}";
        $due = $task->due_at_ms;

        $this->actingAs($owner)->putJson($path, ['reminderLeadMinutes' => 60])->assertOk();
        $this->actingAs($viewer)->putJson($path, ['reminderLeadMinutes' => 1440])->assertOk();
        $this->assertDatabaseHas('inbox_items', [
            'user_id' => $owner->id, 'trip_id' => $trip->id, 'type' => 'task_due', 'source_id' => $task->id,
            'available_at_ms' => $due - 3600000, 'sort_at_ms' => $due, 'dismissed_at_ms' => null,
        ]);

        DB::table('tasks')->where('id', $task->id)->update(['due_at_ms' => $due + 3600000]);
        app(TaskReminderService::class)->reconcileImportedSchedules();
        $this->assertDatabaseCount('inbox_items', 2);
        $this->assertDatabaseHas('inbox_items', [
            'user_id' => $owner->id, 'available_at_ms' => $due, 'sort_at_ms' => $due + 3600000,
        ]);
        $this->getJson('/api/inbox')->assertJsonPath('items.0.dueAt', $due + 3600000);
        $this->actingAs($owner)->getJson('/api/inbox')->assertJsonCount(0, 'items');

        $listId = $task->task_list_id;
        $this->putJson("/api/trips/{$trip->id}/task-lists/{$listId}/tasks/{$task->id}", ['dueAt' => $due])->assertOk();
        $this->assertDatabaseCount('inbox_items', 2);
        $this->assertDatabaseHas('inbox_items', [
            'user_id' => $owner->id, 'available_at_ms' => $due - 3600000, 'sort_at_ms' => $due,
        ]);
        $this->putJson($path, ['reminderLeadMinutes' => null])->assertOk();
        $this->assertDatabaseMissing('inbox_items', ['user_id' => $owner->id]);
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
