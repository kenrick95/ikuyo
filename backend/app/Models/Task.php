<?php

namespace App\Models;

use App\Models\Concerns\HasMsTimestamps;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

class Task extends Model
{
    protected $guarded = [];

    use HasMsTimestamps, SoftDeletes;

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected static function booted(): void
    {
        static::addGlobalScope('activeParent', fn (Builder $query) => $query->whereHas('taskList'));
    }

    public function taskList(): BelongsTo
    {
        return $this->belongsTo(TaskList::class);
    }

    /** @param Builder<Task> $query */
    public function scopeWithReminderFor(Builder $query, User $user): void
    {
        $query->addSelect([
            'reminderLeadMinutes' => DB::table('task_reminders')
                ->select('lead_minutes')
                ->where('user_id', $user->id)
                ->whereColumn('task_id', 'tasks.id'),
        ])->withCasts(['reminderLeadMinutes' => 'integer']);
    }
}
