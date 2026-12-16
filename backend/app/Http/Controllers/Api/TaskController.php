<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CommentGroup;
use App\Models\CommentGroupObject;
use App\Models\Task;
use App\Models\TaskList;
use App\Models\Trip;
use App\Rules\FitsTextColumn;
use App\Services\TaskReminderService;
use App\Services\TripAccessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TaskController extends Controller
{
    private const SHARED_FIELDS = [
        'title' => 'title',
        'description' => 'description',
        'index' => 'index',
        'status' => 'status',
        'dueAt' => 'due_at_ms',
        'completedAt' => 'completed_at_ms',
    ];

    public function storeList(Request $request, Trip $trip): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'index' => ['required', 'integer'],
            'status' => ['required', 'integer'],
            'id' => ['nullable', 'string', 'max:40'],
        ]);
        $list = $trip->taskLists()->create([
            'id' => $data['id'] ?? (string) Str::uuid(),
            'title' => $data['title'],
            'index' => $data['index'],
            'status' => $data['status'],
        ]);

        return response()->json($list, 201);
    }

    public function updateList(Request $request, Trip $trip, string $taskList): JsonResponse
    {
        $list = $this->list($trip, $taskList);
        $list->update($request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'index' => ['sometimes', 'integer'],
            'status' => ['sometimes', 'integer'],
        ]));

        return response()->json($list->fresh('tasks'));
    }

    public function destroyList(Trip $trip, string $taskList): JsonResponse
    {
        $list = $this->list($trip, $taskList);
        DB::transaction(function () use ($list): void {
            foreach ($list->tasks as $task) {
                $this->deleteTaskComments($task->id);
            }
            $list->delete();
        });

        return response()->json(['ok' => true]);
    }

    public function storeTaskById(Request $request, TaskList $taskList): JsonResponse
    {
        abort_unless($request->user(), 401);
        $taskList->load('trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($taskList->trip, $request->user()), 403);
        $access->ensureContentWritable(Trip::query()->findOrFail($taskList->trip_id));
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', new FitsTextColumn],
            'index' => ['required', 'integer'],
            'status' => ['required', 'integer'],
            'dueAt' => ['nullable', 'integer'],
            'completedAt' => ['nullable', 'integer'],
            'id' => ['nullable', 'string', 'max:40'],
        ]);
        $task = $taskList->tasks()->create([
            'id' => $data['id'] ?? (string) Str::uuid(),
            'title' => $data['title'],
            'description' => empty($data['description']) ? null : $data['description'],
            'index' => $data['index'],
            'status' => $data['status'],
            'due_at_ms' => empty($data['dueAt'] ?? null) ? null : ($data['dueAt'] ?? null),
            'completed_at_ms' => empty($data['completedAt'] ?? null) ? null : ($data['completedAt'] ?? null),
        ]);

        return response()->json($task, 201);
    }

    public function storeTask(Request $request, Trip $trip, string $taskList): JsonResponse
    {
        $list = $this->list($trip, $taskList);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', new FitsTextColumn],
            'index' => ['required', 'integer'],
            'status' => ['required', 'integer'],
            'dueAt' => ['nullable', 'integer'],
            'completedAt' => ['nullable', 'integer'],
            'id' => ['nullable', 'string', 'max:40'],
        ]);
        $task = $list->tasks()->create([
            'id' => $data['id'] ?? (string) Str::uuid(),
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'index' => $data['index'],
            'status' => $data['status'],
            'due_at_ms' => $data['dueAt'] ?? null,
            'completed_at_ms' => $data['completedAt'] ?? null,
        ]);

        return response()->json($task, 201);
    }

    public function updateTask(Request $request, Trip $trip, string $taskList, string $task, TaskReminderService $reminders): JsonResponse
    {
        return $this->updateById($request, $this->task($trip, $taskList, $task), $reminders);
    }

    public function destroyTask(Trip $trip, string $taskList, string $task): JsonResponse
    {
        $record = $this->task($trip, $taskList, $task);
        DB::transaction(function () use ($record): void {
            $this->deleteTaskComments($record->id);
            $record->delete();
        });

        return response()->json(['ok' => true]);
    }

    public function updateListById(Request $request, TaskList $taskList): JsonResponse
    {
        abort_unless($request->user(), 401);
        $taskList->load('trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($taskList->trip, $request->user()), 403);
        $access->ensureContentWritable(Trip::query()->findOrFail($taskList->trip_id));
        $data = $request->validate(['title' => ['sometimes', 'string', 'max:255'], 'index' => ['sometimes', 'integer'], 'status' => ['sometimes', 'integer']]);
        $taskList->update($data);

        return response()->json($taskList->fresh('tasks'));
    }

    public function destroyById(Request $request, Task $task): JsonResponse
    {
        abort_unless($request->user(), 401);
        $task->load('taskList.trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($task->taskList->trip, $request->user()), 403);
        $access->ensureContentWritable(Trip::query()->findOrFail($task->taskList()->value('trip_id')));
        DB::transaction(function () use ($task): void {
            $this->deleteTaskComments($task->id);
            $task->delete();
        });

        return response()->json(['ok' => true]);
    }

    public function destroyListById(Request $request, TaskList $taskList): JsonResponse
    {
        abort_unless($request->user(), 401);
        $taskList->load('trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($taskList->trip, $request->user()), 403);
        $access->ensureContentWritable(Trip::query()->findOrFail($taskList->trip_id));
        DB::transaction(function () use ($taskList): void {
            foreach ($taskList->tasks as $task) {
                $this->deleteTaskComments($task->id);
            }
            $taskList->delete();
        });

        return response()->json(['ok' => true]);
    }

    private function deleteTaskComments(string $taskId): void
    {
        $object = CommentGroupObject::where('object_type', 5)->where('object_id', $taskId)->first();
        if (! $object) {
            return;
        }
        $group = CommentGroup::query()->find($object->comment_group_id);
        if ($group) {
            $group->comments()->update(['deleted_with_group' => true]);
            $group->comments()->delete();
            $group->delete();
        }
        $object->delete();
    }

    public function reorderTasks(Request $request, Trip $trip): JsonResponse
    {
        $items = $request->validate(['tasks' => ['required', 'array'], 'tasks.*.id' => ['required', 'string'], 'tasks.*.index' => ['required', 'integer', 'min:0']])['tasks'];
        DB::transaction(function () use ($items, $trip): void {
            foreach ($items as $item) {
                Task::whereKey($item['id'])->whereHas('taskList', fn ($q) => $q->where('trip_id', $trip->id))->update(['index' => $item['index'], 'updated_at_ms' => nowMs()]);
            }
        });

        return response()->json(['ok' => true]);
    }

    public function reorderLists(Request $request, Trip $trip): JsonResponse
    {
        $items = $request->validate(['taskLists' => ['required', 'array'], 'taskLists.*.id' => ['required', 'string'], 'taskLists.*.index' => ['required', 'integer', 'min:0']])['taskLists'];
        foreach ($items as $item) {
            TaskList::whereKey($item['id'])->where('trip_id', $trip->id)->update(['index' => $item['index'], 'updated_at_ms' => nowMs()]);
        }

        return response()->json(['ok' => true]);
    }

    public function reorderById(Request $request, Task $task): JsonResponse
    {
        abort_unless($request->user(), 401);
        $task->load('taskList.trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($task->taskList->trip, $request->user()), 403);
        $access->ensureContentWritable(Trip::query()->findOrFail($task->taskList()->value('trip_id')));
        $data = $request->validate(['index' => ['required', 'integer']]);
        $task->update(['index' => $data['index']]);

        return response()->json($task->fresh());
    }

    public function moveById(Request $request, Task $task): JsonResponse
    {
        abort_unless($request->user(), 401);
        $task->load('taskList.trip');
        $access = app(TripAccessService::class);
        abort_unless($access->canEdit($task->taskList->trip, $request->user()), 403);
        $trip = Trip::query()->findOrFail($task->taskList()->value('trip_id'));
        $access->ensureContentWritable($trip);
        $data = $request->validate(['toTaskListId' => ['required', 'string'], 'newIndex' => ['required', 'integer', 'min:0']]);
        $target = TaskList::query()->where('trip_id', $trip->id)->findOrFail($data['toTaskListId']);
        $task->update(['task_list_id' => $target->id, 'index' => $data['newIndex']]);

        return response()->json($task->fresh());
    }

    public function updateById(Request $request, Task $task, TaskReminderService $reminders): JsonResponse
    {
        $user = $request->user();
        abort_unless($user, 401);
        $task->load('taskList.trip');
        $access = app(TripAccessService::class);
        $trip = $task->taskList->trip;
        $changesReminder = $request->has('reminderLeadMinutes');
        if (! $changesReminder || $request->hasAny(array_keys(self::SHARED_FIELDS))) {
            abort_unless($access->canEdit($trip, $user), 403);
        }
        if ($changesReminder) {
            abort_unless($reminders->visibleTasks($user)->where('tasks.id', $task->id)->exists(), 403);
        }
        $access->ensureContentWritable($trip);
        $data = $request->validate([
            'title' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string', new FitsTextColumn],
            'index' => ['sometimes', 'integer'],
            'status' => ['sometimes', 'integer'],
            'dueAt' => ['nullable', 'integer'],
            'completedAt' => ['nullable', 'integer'],
            'reminderLeadMinutes' => ['sometimes', 'nullable', 'integer', Rule::in(TaskReminderService::LEAD_MINUTES)],
        ]);
        $updates = [];
        foreach (self::SHARED_FIELDS as $key => $column) {
            if (array_key_exists($key, $data)) {
                $updates[$column] = $data[$key];
            }
        }
        if ($updates) {
            $task->update($updates);
        }

        if ($changesReminder) {
            $lead = $data['reminderLeadMinutes'] === null ? null : (int) $data['reminderLeadMinutes'];
            $dueAt = $task->due_at_ms === null ? null : (int) $task->due_at_ms;
            if ($lead !== null && ($dueAt === null || ! in_array((int) $task->status, [0, 1], true))) {
                throw ValidationException::withMessages(['reminderLeadMinutes' => 'An Inbox reminder requires an open task with a due date.']);
            }
            // Trip lifecycle middleware commits the task and reminder together.
            $reminders->save($user, $task->id, $trip->id, $dueAt, $lead);
        }

        return response()->json(Task::query()->withReminderFor($user)->findOrFail($task->id));
    }

    public function moveTask(Request $request, Trip $trip, string $task): JsonResponse
    {
        $data = $request->validate(['toTaskListId' => ['required', 'string'], 'newIndex' => ['required', 'integer', 'min:0']]);
        $taskRecord = Task::whereKey($task)->whereHas('taskList', fn ($q) => $q->where('trip_id', $trip->id))->firstOrFail();
        $target = $trip->taskLists()->whereKey($data['toTaskListId'])->firstOrFail();
        DB::transaction(function () use ($taskRecord, $target, $data): void {
            $taskRecord->update(['task_list_id' => $target->id, 'index' => $data['newIndex']]);
        });

        return response()->json($taskRecord->fresh());
    }

    private function list(Trip $trip, string $id): TaskList
    {
        return $trip->taskLists()->whereKey($id)->firstOrFail();
    }

    private function task(Trip $trip, string $listId, string $id): Task
    {
        return $this->list($trip, $listId)->tasks()->whereKey($id)->firstOrFail();
    }
}

function nowMs(): int
{
    return (int) round(microtime(true) * 1000);
}
