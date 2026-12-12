<?php

namespace App\Http\Controllers\Api;

use App\Enums\TripRole;
use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InboxController extends Controller
{
    private const LEAD_MINUTES = [0, 60, 1440, 10080];

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $items = $this->eligibleTasks($user)
            ->join('task_reminders as r', 'r.task_id', '=', 'tasks.id')
            ->where('r.user_id', $user->id)
            ->whereRaw('tasks.due_at_ms <= ? + r.lead_minutes * 60000', [now()->getTimestampMs()])
            ->where(fn (Builder $query) => $query->whereNull('r.dismissed_due_at_ms')
                ->orWhereColumn('r.dismissed_due_at_ms', '<>', 'tasks.due_at_ms'))
            ->orderBy('tasks.due_at_ms')
            ->orderBy('tasks.id')
            ->get([
                'tasks.id as task_id', 'tasks.title as task_title', 'tasks.due_at_ms',
                'trips.id as trip_id', 'trips.title as trip_title', 'trips.timezone',
                'r.lead_minutes',
            ])
            ->map(fn (object $row): array => [
                'type' => 'task_due',
                'taskId' => $row->task_id,
                'taskTitle' => $row->task_title,
                'tripId' => $row->trip_id,
                'tripTitle' => $row->trip_title,
                'timeZone' => $row->timezone,
                'dueAt' => (int) $row->due_at_ms,
                'leadMinutes' => (int) $row->lead_minutes,
            ]);

        return response()->json(['items' => $items]);
    }

    public function taskReminder(Request $request, string $task): JsonResponse
    {
        $user = $request->user();
        $dueAt = $this->eligibleTasks($user)->where('tasks.id', $task)->value('tasks.due_at_ms');
        abort_if($dueAt === null, 404);
        $reminder = $this->reminder($user, $task)->first();

        return response()->json([
            'leadMinutes' => $reminder ? (int) $reminder->lead_minutes : null,
            'dismissed' => $reminder?->dismissed_due_at_ms !== null
                && (int) $reminder->dismissed_due_at_ms === (int) $dueAt,
        ]);
    }

    public function updateTaskReminder(Request $request, string $task): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['leadMinutes' => ['present', 'nullable', 'integer', Rule::in(self::LEAD_MINUTES)]]);
        $lead = $data['leadMinutes'] === null ? null : (int) $data['leadMinutes'];

        // Trip lifecycle middleware holds the trip lock for task mutations.
        $dueAt = $this->eligibleTasks($user)->where('tasks.id', $task)->value('tasks.due_at_ms');
        abort_if($dueAt === null, 404);
        $query = $this->reminder($user, $task);
        $existing = $query->first();
        $dismissed = false;
        if ($lead === null) {
            $query->delete();
        } elseif ($existing && (int) $existing->lead_minutes === $lead) {
            $dismissed = $existing->dismissed_due_at_ms !== null
                && (int) $existing->dismissed_due_at_ms === (int) $dueAt;
        } else {
            DB::table('task_reminders')->upsert([
                'user_id' => $user->id,
                'task_id' => $task,
                'lead_minutes' => $lead,
                'dismissed_due_at_ms' => null,
            ], ['user_id', 'task_id'], ['lead_minutes', 'dismissed_due_at_ms']);
        }

        return response()->json(['leadMinutes' => $lead, 'dismissed' => $dismissed]);
    }

    public function dismissTaskReminder(Request $request, string $task): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'dueAt' => ['required', 'integer'],
            'leadMinutes' => ['required', 'integer', Rule::in(self::LEAD_MINUTES)],
        ]);
        $dueAt = (int) $data['dueAt'];
        $lead = (int) $data['leadMinutes'];
        abort_if($dueAt > now()->getTimestampMs() + $lead * 60000, 409, 'This reminder is not due yet.');

        // A dismissal from a stale Inbox cannot hide a reminder for a new date or lead time.
        $this->reminder($user, $task)
            ->where('lead_minutes', $lead)
            ->whereExists($this->eligibleTasks($user)
                ->whereColumn('tasks.id', 'task_reminders.task_id')
                ->where('tasks.due_at_ms', $dueAt))
            ->update(['dismissed_due_at_ms' => $dueAt]);

        return response()->json(['ok' => true]);
    }

    private function reminder(User $user, string $task): Builder
    {
        return DB::table('task_reminders')->where('user_id', $user->id)->where('task_id', $task);
    }

    private function eligibleTasks(User $user): Builder
    {
        return DB::table('tasks')
            ->join('task_lists', 'task_lists.id', '=', 'tasks.task_list_id')
            ->join('trips', 'trips.id', '=', 'task_lists.trip_id')
            ->join('trip_user as membership', 'membership.trip_id', '=', 'trips.id')
            ->where('membership.user_id', $user->id)
            ->when(! $user->isAdmin(), fn (Builder $query) => $query->where(
                fn (Builder $query) => $query->where('membership.role', '<>', TripRole::Viewer->value)
                    ->orWhereNull('trips.viewer_show_tasks')
                    ->orWhere('trips.viewer_show_tasks', true)
            ))
            ->whereNull('tasks.deleted_at')
            ->whereNull('task_lists.deleted_at')
            ->whereNull('trips.deleted_at')
            ->whereNull('trips.archived_at_ms')
            ->whereIn('tasks.status', [0, 1])
            ->whereNotNull('tasks.due_at_ms');
    }
}
