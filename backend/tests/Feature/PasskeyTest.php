<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Tests\TestCase;

class PasskeyTest extends TestCase
{
    use RefreshDatabase;

    private const ENDPOINT = '/api/auth/passkeys';

    protected function setUp(): void
    {
        parent::setUp();

        config(['app.url' => 'https://ikuyo.example.com']);
    }

    public function test_login_options_do_not_disclose_enrollment_and_failed_verification_consumes_the_challenge(): void
    {
        $user = $this->user('member@example.com');
        $user->passkeys()->create([
            'name' => 'Saved passkey', 'credential_hash' => hash('sha256', 'known-key'),
            'credential' => '{}', 'created_at' => now(),
        ]);
        $known = $this->postJson(self::ENDPOINT . '/login/options', ['email' => $user->email])
            ->assertOk()->assertJsonPath('rpId', 'ikuyo.example.com')->assertJsonPath('userVerification', 'required')->json();
        $this->withCredentials()->withCookie(config('session.cookie'), $this->app['session.store']->getId());
        $unknown = $this->postJson(self::ENDPOINT . '/login/options', ['email' => 'unknown@example.com'])
            ->assertOk()->json();

        $this->assertSame(Arr::except($known, ['challenge']), Arr::except($unknown, ['challenge']));
        $this->assertEmpty($known['allowCredentials'] ?? []);
        $this->assertNotSame($known['challenge'], $unknown['challenge']);
        $this->assertDatabaseCount('passkey_challenges', 1);

        $this->postJson(self::ENDPOINT . '/login', ['credential' => '{}'])->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 0);
        $this->postJson(self::ENDPOINT . '/login', ['credential' => '{}'])->assertUnprocessable();
        $this->assertGuest();
    }

    public function test_another_session_cannot_consume_the_challenge_and_expired_challenges_are_pruned(): void
    {
        $this->postJson(self::ENDPOINT . '/login/options', ['email' => 'member@example.com'])->assertOk();
        $this->app['session.store']->regenerate();

        $this->postJson(self::ENDPOINT . '/login', ['credential' => '{}'])->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 1);

        $this->travel(4)->minutes();
        $this->postJson(self::ENDPOINT . '/login/options', ['email' => 'member@example.com'])->assertOk();
        $this->assertDatabaseCount('passkey_challenges', 1);
    }

    public function test_enrollment_requires_a_recent_sign_in_for_the_same_user(): void
    {
        $user = $this->user('member@example.com');
        $this->postJson(self::ENDPOINT . '/registration/options')->assertUnauthorized();
        $this->actingAs($user)->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();

        $this->postJson(self::ENDPOINT . '/registration/options')->assertOk()
            ->assertJsonPath('authenticatorSelection.residentKey', 'required')
            ->assertJsonPath('authenticatorSelection.userVerification', 'required');
        $this->actingAs($this->user('other@example.com'))
            ->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();

        $this->travel(11)->minutes();
        $this->actingAs($user)->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
    }

    public function test_a_user_cannot_rename_or_remove_another_users_passkey(): void
    {
        $user = $this->user('member@example.com');
        $passkey = $user->passkeys()->create([
            'name' => 'Saved passkey', 'credential_hash' => hash('sha256', 'known-key'),
            'credential' => '{}', 'created_at' => now(),
        ]);

        $this->actingAs($this->user('other@example.com'));
        $this->patchJson(self::ENDPOINT . '/' . $passkey->id, ['name' => 'Other name'])->assertNotFound();
        $this->deleteJson(self::ENDPOINT . '/' . $passkey->id)->assertNotFound();
        $this->assertDatabaseHas('passkeys', ['id' => $passkey->id, 'name' => 'Saved passkey']);

        $this->actingAs($user)->deleteJson('/api/users/me', ['confirmation' => 'DELETE'])->assertOk();
        $this->assertDatabaseMissing('passkeys', ['id' => $passkey->id]);
    }

    private function user(string $email): User
    {
        return User::create([
            'id' => (string) Str::uuid(),
            'handle' => Str::random(12),
            'email' => $email,
            'password_hash' => Hash::make('password123'),
            'activated' => true,
        ]);
    }
}
