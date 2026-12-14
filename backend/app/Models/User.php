<?php

namespace App\Models;

use App\Models\Concerns\HasMsTimestamps;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Passport\Contracts\OAuthenticatable;
use Laravel\Passport\HasApiTokens;

#[Hidden(['password_hash', 'reset_token', 'remember_token', 'google_subject', 'experimental_features', 'reminder_emails_enabled'])]
class User extends Authenticatable implements OAuthenticatable
{
    protected $guarded = [];

    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasMsTimestamps, Notifiable, SoftDeletes;

    public $incrementing = false;

    protected $keyType = 'string';

    public $timestamps = false;

    protected function casts(): array
    {
        return ['experimental_features' => 'boolean', 'reminder_emails_enabled' => 'boolean'];
    }

    public function isAdmin(): bool
    {
        return $this->role === 'admin';
    }

    public function getAuthPasswordName(): string
    {
        return 'password_hash';
    }

    public function getAuthPassword(): string
    {
        return (string) $this->password_hash;
    }

    /** @return HasMany<Passkey, $this> */
    public function passkeys(): HasMany
    {
        return $this->hasMany(Passkey::class);
    }

    // Inverse of Trip::users(): trips a user belongs to, with their role on the pivot.
    public function trips(): BelongsToMany
    {
        return $this->belongsToMany(Trip::class, 'trip_user')
            ->withPivot('id', 'role', 'created_at_ms', 'updated_at_ms');
    }
}
