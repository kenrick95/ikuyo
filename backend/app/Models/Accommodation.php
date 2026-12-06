<?php

namespace App\Models;

use App\Models\Concerns\HasMsTimestamps;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * @phpstan-import-type Room from \App\Services\AccommodationRoomPlan
 *
 * @property list<Room>|null $room_plan
 */
class Accommodation extends Model
{
    protected $guarded = [];

    // Public trip links and sync payloads omit lodging assignments.
    protected $hidden = ['room_plan'];

    use HasMsTimestamps, SoftDeletes;

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected function casts(): array
    {
        return ['room_plan' => 'array'];
    }

    public function trip(): BelongsTo
    {
        return $this->belongsTo(Trip::class);
    }
}
