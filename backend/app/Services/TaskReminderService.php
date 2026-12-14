<?php

namespace App\Services;

use App\Enums\TripRole;
use App\Models\Task;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class TaskReminderService
{
    public const TYPE = 'task_due';

    public const LEAD_MINUTES = [0, 60, 1440, 10080];

    public function visibleTasks(?User $user = null): Builder
    {
        return DB::table('tasks')
            ->join('task_lists', 'task_lists.id', '=', 'tasks.task_list_id')
            ->join('trips', 'trips.id', '=', 'task_lists.trip_id')
            ->join('trip_user as membership', 'membership.trip_id', '=', 'trips.id')
            ->join('users as recipient', 'recipient.id', '=', 'membership.user_id')
            ->when($user, fn (Builder $query, User $user) => $query->where('recipient.id', $user->id))
            ->where(fn (Builder $query) => $query->where('recipient.role', 'admin')
                ->orWhere('membership.role', '<>', TripRole::Viewer->value)
                ->orWhereNull('trips.viewer_show_tasks')
                ->orWhere('trips.viewer_show_tasks', true))
            ->whereNull('recipient.deleted_at')
            ->whereNull('tasks.deleted_at')
            ->whereNull('task_lists.deleted_at')
            ->whereNull('trips.deleted_at');
    }

    public function eligibleTasks(?User $user = null): Builder
    {
        return $this->visibleTasks($user)
            ->whereNull('trips.archived_at_ms')
            ->whereIn('tasks.status', [0, 1])
            ->whereNotNull('tasks.due_at_ms');
    }

    public function activeItems(?User $user = null): Builder
    {
        return $this->eligibleTasks($user)
            ->join('inbox_items as i', fn ($join) => $join->on('i.source_id', '=', 'tasks.id')
                ->on('i.user_id', '=', 'recipient.id'))
            ->join('task_reminders as r', 'r.inbox_item_id', '=', 'i.id')
            ->where('i.type', self::TYPE)
            ->whereNull('i.dismissed_at_ms')
            ->whereColumn('i.sort_at_ms', 'tasks.due_at_ms')
            ->where('i.available_at_ms', '<=', now()->getTimestampMs());
    }

    public function save(User $user, string $task, string $trip, ?int $dueAt, ?int $lead): void
    {
        $query = DB::table('task_reminders')->where('user_id', $user->id)->where('task_id', $task);
        $current = $query->lockForUpdate()->first(['lead_minutes', 'inbox_item_id']);
        if ($current && $lead === (int) $current->lead_minutes) {
            return;
        }

        if ($lead === null) {
            if ($current?->inbox_item_id !== null) {
                $item = DB::table('inbox_items')->where('id', $current->inbox_item_id)
                    ->whereNull('dismissed_at_ms')->lockForUpdate()->first(['id']);
                // Keep delivery history when the user turns this reminder off and back on.
                if ($item && ! DB::table('inbox_item_deliveries')->where('inbox_item_id', $item->id)->exists()) {
                    $this->deletePendingItem($item->id);
                }
            }
            $query->delete();
        } else {
            $itemId = $dueAt === null ? null : $this->updateSchedule($user->id, $task, $trip, $dueAt, $lead);
            DB::table('task_reminders')->upsert([
                'user_id' => $user->id,
                'task_id' => $task,
                'lead_minutes' => $lead,
                'inbox_item_id' => $itemId,
            ], ['user_id', 'task_id'], ['lead_minutes', 'inbox_item_id']);
        }
    }

    public function reschedule(Task $task): void
    {
        $taskId = $task->id;
        $tripId = $task->taskList()->value('trip_id');
        if ($tripId === null) {
            return;
        }
        $dueAt = $task->due_at_ms === null ? null : (int) $task->due_at_ms;

        DB::table('task_reminders')->where('task_id', $taskId)->lockForUpdate()
            ->chunkById(500, function ($reminders) use ($taskId, $tripId, $dueAt): void {
                foreach ($reminders as $reminder) {
                    $this->deletePendingItem($reminder->inbox_item_id);
                    $itemId = $dueAt === null ? null : $this->createItem(
                        $reminder->user_id, $taskId, $tripId, $dueAt, (int) $reminder->lead_minutes
                    );
                    DB::table('task_reminders')->where('task_id', $taskId)->where('user_id', $reminder->user_id)
                        ->update(['inbox_item_id' => $itemId]);
                }
            }, 'user_id');
    }

    public function reconcileImportedSchedules(): void
    {
        // The backup import writes directly to tables, so it bypasses the task observer.
        Task::query()
            ->join('task_lists as source_list', 'source_list.id', '=', 'tasks.task_list_id')
            ->select('tasks.*')
            ->whereExists(
                DB::table('task_reminders as r')
                    ->leftJoin('inbox_items as i', 'i.id', '=', 'r.inbox_item_id')
                    ->whereColumn('r.task_id', 'tasks.id')
                    ->where(fn (Builder $query) => $query
                        ->where(fn (Builder $query) => $query
                            ->whereNull('tasks.due_at_ms')->whereNotNull('i.id'))
                        ->orWhere(fn (Builder $query) => $query
                            ->whereNotNull('tasks.due_at_ms')
                            ->where(fn (Builder $query) => $query
                                ->whereNull('i.id')
                                ->orWhereColumn('i.sort_at_ms', '<>', 'tasks.due_at_ms')
                                ->orWhereColumn('i.trip_id', '<>', 'source_list.trip_id'))))
            )->eachById(fn (Task $task) => $this->reschedule($task), column: 'tasks.id', alias: 'id');
    }

    public function undoDismissal(User $user, string $id): bool
    {
        // Lock the preference before touching its Inbox item, as during a reschedule.
        $preference = DB::table('task_reminders')->where('user_id', $user->id)->where('inbox_item_id', $id);
        $current = $preference->lockForUpdate()->first();
        if ($current === null) {
            return false;
        }

        $dismissal = DB::table('inbox_items')->where('user_id', $user->id)->where('type', self::TYPE)
            ->where('id', $id)->whereNotNull('dismissed_at_ms');
        $item = $dismissal->lockForUpdate()->first();
        if ($item === null || ! $this->eligibleTasks($user)->where('tasks.id', $item->source_id)
            ->where('tasks.due_at_ms', $item->sort_at_ms)->exists()) {
            return false;
        }

        // A new ID keeps a retry of this Undo from clearing a later dismissal.
        $replacement = $this->createItem(
            $user->id, $item->source_id, $item->trip_id, (int) $item->sort_at_ms, (int) $current->lead_minutes
        );
        $preference->update(['inbox_item_id' => $replacement]);
        DB::table('inbox_item_deliveries')->where('inbox_item_id', $id)->update(['inbox_item_id' => $replacement]);
        $dismissal->delete();

        return true;
    }

    private function deletePendingItem(int|string|null $id): void
    {
        if ($id !== null) {
            DB::table('inbox_items')->where('id', $id)->whereNull('dismissed_at_ms')->delete();
        }
    }

    private function updateSchedule(string $userId, string $task, string $trip, int $dueAt, int $lead): int
    {
        $item = DB::table('inbox_items')->where([
            'user_id' => $userId, 'type' => self::TYPE, 'source_id' => $task,
            'trip_id' => $trip, 'sort_at_ms' => $dueAt,
        ])->orderByDesc('id')->lockForUpdate()->first(['id', 'dismissed_at_ms']);

        if ($item && $item->dismissed_at_ms === null) {
            DB::table('inbox_items')->where('id', $item->id)->update(['available_at_ms' => $dueAt - $lead * 60000]);

            return (int) $item->id;
        }

        $id = $this->createItem($userId, $task, $trip, $dueAt, $lead);
        if ($item) {
            DB::table('inbox_item_deliveries')->where('inbox_item_id', $item->id)->update(['inbox_item_id' => $id]);
        }

        return $id;
    }

    private function createItem(string $userId, string $task, string $trip, int $dueAt, int $lead): int
    {
        return DB::table('inbox_items')->insertGetId([
            'user_id' => $userId,
            'trip_id' => $trip,
            'type' => self::TYPE,
            'source_id' => $task,
            'available_at_ms' => $dueAt - $lead * 60000,
            'sort_at_ms' => $dueAt,
        ]);
    }
}
