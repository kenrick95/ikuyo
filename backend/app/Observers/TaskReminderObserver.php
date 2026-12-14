<?php

namespace App\Observers;

use App\Models\Task;
use App\Services\TaskReminderService;
use Illuminate\Support\Facades\DB;

class TaskReminderObserver
{
    public function __construct(private readonly TaskReminderService $reminders) {}

    public function updated(Task $task): void
    {
        if ($task->wasChanged('due_at_ms')) {
            $this->reminders->reschedule($task);
        }
    }

    public function forceDeleted(Task $task): void
    {
        DB::table('inbox_items')->where('type', TaskReminderService::TYPE)->where('source_id', $task->id)->delete();
    }
}
