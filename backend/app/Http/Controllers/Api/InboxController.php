<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\TaskReminderService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Pagination\Cursor;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InboxController extends Controller
{
    public function __construct(private readonly TaskReminderService $reminders) {}

    public function index(Request $request): JsonResponse
    {
        $data = $request->validate([
            'view' => ['sometimes', Rule::in(['active', 'dismissed'])],
            'limit' => ['sometimes', 'integer', 'min:1', 'max:50'],
            'cursor' => ['sometimes', 'string', 'max:512'],
        ]);
        $dismissed = ($data['view'] ?? 'active') === 'dismissed';
        $cursor = $this->cursor($data['cursor'] ?? null, $dismissed);
        $user = $request->user();
        if ($dismissed) {
            $query = $this->reminders->visibleTasks($user)
                ->join('inbox_items as i', 'i.source_id', '=', 'tasks.id')
                ->where('i.type', TaskReminderService::TYPE)
                ->where('i.user_id', $user->id)
                ->whereNotNull('i.dismissed_at_ms')
                ->select('i.id as dismissal_id', 'i.sort_at_ms as due_at_ms', 'i.dismissed_at_ms')
                ->orderByDesc('i.dismissed_at_ms')
                ->orderByDesc('dismissal_id');
        } else {
            $query = $this->reminders->activeItems($user)
                ->select('tasks.due_at_ms', 'r.lead_minutes')
                ->orderBy('tasks.due_at_ms')
                ->orderBy('task_id');
        }

        $page = $query->addSelect('tasks.id as task_id', 'tasks.title as task_title', 'trips.id as trip_id', 'trips.title as trip_title', 'trips.timezone')
            ->cursorPaginate((int) ($data['limit'] ?? 20), cursor: $cursor);
        $items = [];
        foreach ($page->items() as $row) {
            $items[] = [
                'type' => 'task_due',
                'taskId' => $row->task_id,
                'taskTitle' => $row->task_title,
                'tripId' => $row->trip_id,
                'tripTitle' => $row->trip_title,
                'timeZone' => $row->timezone,
                'dueAt' => (int) $row->due_at_ms,
                'leadMinutes' => $dismissed ? null : (int) $row->lead_minutes,
                'dismissalId' => $dismissed ? (int) $row->dismissal_id : null,
                'dismissedAt' => empty($row->dismissed_at_ms) ? null : (int) $row->dismissed_at_ms,
            ];
        }

        return response()->json(['items' => $items, 'nextCursor' => $page->nextCursor()?->encode()]);
    }

    private function cursor(?string $encoded, bool $dismissed): ?Cursor
    {
        if ($encoded === null) {
            return null;
        }

        $cursor = Cursor::fromEncoded($encoded);
        $parameters = $cursor?->toArray() ?? [];
        $valid = $dismissed
            ? is_int($parameters['dismissal_id'] ?? null) && is_int($parameters['i.dismissed_at_ms'] ?? null)
            : is_int($parameters['tasks.due_at_ms'] ?? null) && is_string($parameters['task_id'] ?? null);
        abort_unless($valid && ($parameters['_pointsToNextItems'] ?? false) === true, 422, 'Invalid Inbox cursor.');

        return $cursor;
    }

    public function dismissTaskReminder(Request $request, string $task): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate([
            'dueAt' => ['required', 'integer'],
            'leadMinutes' => ['required', 'integer', Rule::in(TaskReminderService::LEAD_MINUTES)],
        ]);
        $dueAt = (int) $data['dueAt'];
        $lead = (int) $data['leadMinutes'];
        $now = now()->getTimestampMs();
        abort_if($dueAt > $now + $lead * 60000, 409, 'This reminder is not due yet.');

        // Only dismiss the schedule the client actually saw.
        $itemId = $this->reminders->eligibleTasks($user)
            ->join('task_reminders as r', 'r.task_id', '=', 'tasks.id')
            ->join('inbox_items as i', 'i.id', '=', 'r.inbox_item_id')
            ->where('tasks.id', $task)->where('tasks.due_at_ms', $dueAt)
            ->where('r.user_id', $user->id)->where('r.lead_minutes', $lead)->where('i.sort_at_ms', $dueAt)
            ->value('i.id');
        if ($itemId === null) {
            return response()->json(['ok' => true, 'dismissalId' => null]);
        }
        DB::table('inbox_items')->where('id', $itemId)->whereNull('dismissed_at_ms')
            ->update(['dismissed_at_ms' => $now]);

        return response()->json(['ok' => true, 'dismissalId' => (int) $itemId]);
    }

    public function undoDismissal(Request $request, string $dismissal): JsonResponse
    {
        return response()->json(['restored' => $this->reminders->undoDismissal($request->user(), $dismissal)]);
    }
}
