<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

/**
 * @property Carbon $created_at
 * @property Carbon|null $last_used_at
 */
class Passkey extends Model
{
    public $timestamps = false;

    protected $fillable = ['credential_hash', 'credential', 'name', 'created_at', 'last_used_at'];

    protected function casts(): array
    {
        return [
            'created_at' => 'datetime',
            'last_used_at' => 'datetime',
        ];
    }
}
