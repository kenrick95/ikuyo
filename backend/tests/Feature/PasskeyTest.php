<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\AccountDeletionService;
use App\Services\PasskeyWebAuthn;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\PasskeyAuthenticator;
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
        $this->useSession($this->app['session.store']->getId());
        $unknown = $this->postJson(self::ENDPOINT . '/login/options', ['email' => 'unknown@example.com'])
            ->assertOk()->json();

        $this->assertSame(Arr::except($known, ['challenge']), Arr::except($unknown, ['challenge']));
        $this->assertEmpty($known['allowCredentials'] ?? []);
        $this->assertNotSame($known['challenge'], $unknown['challenge']);
        $this->assertDatabaseCount('passkey_challenges', 2);

        $this->submitAssertion($known['challenge'], '{}')->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 1);
        $this->submitAssertion($known['challenge'], '{}')->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 1);
        $this->submitAssertion($unknown['challenge'], '{}')->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 0);
        $this->assertGuest();
    }

    public function test_another_session_cannot_consume_the_challenge_and_expired_challenges_are_pruned(): void
    {
        $challenge = $this->loginChallenge('member@example.com');
        $session = $this->app['session.store']->getId();

        $this->submitAssertion($challenge, '{}')->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 1);

        $this->travel(4)->minutes();
        $this->postJson(self::ENDPOINT . '/login/options', ['email' => 'member@example.com'])->assertOk();
        $this->assertDatabaseCount('passkey_challenges', 1);
        $this->useSession($session);
        $this->submitAssertion($challenge, '{}')->assertUnprocessable();
        $this->assertDatabaseCount('passkey_challenges', 1);
    }

    public function test_enrollment_requires_a_recent_sign_in_for_the_same_user(): void
    {
        $user = $this->user('member@example.com');
        $this->postJson(self::ENDPOINT . '/registration/options')->assertUnauthorized();
        $this->actingAs($user)->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();

        $this->useSession($this->app['session.store']->getId());
        $challenge = $this->postJson(self::ENDPOINT . '/registration/options')->assertOk()
            ->assertJsonPath('authenticatorSelection.residentKey', 'required')
            ->assertJsonPath('authenticatorSelection.userVerification', 'required')->json('challenge');
        $this->actingAs($this->user('other@example.com'))
            ->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
        $this->registerPasskey($challenge, new PasskeyAuthenticator($user->id))->assertUnprocessable();
        $this->assertDatabaseCount('passkeys', 0);

        $this->travel(11)->minutes();
        $this->actingAs($user)->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
    }

    public function test_concurrent_enrollments_can_finish_after_the_recent_sign_in_window(): void
    {
        $user = $this->user('member@example.com');
        $this->passwordLogin($user);

        $this->travel(9)->minutes();
        $first = $this->postJson(self::ENDPOINT . '/registration/options')->assertOk()->json('challenge');
        $second = $this->postJson(self::ENDPOINT . '/registration/options')->assertOk()->json('challenge');
        $firstAuthenticator = new PasskeyAuthenticator($user->id);
        $secondAuthenticator = new PasskeyAuthenticator($user->id);

        $this->travel(2)->minutes();
        $this->registerPasskey($first, $firstAuthenticator)->assertCreated()->assertJsonCount(1, 'data');
        $this->registerPasskey($second, $secondAuthenticator)->assertCreated()->assertJsonCount(2, 'data');
        $this->registerPasskey($first, $firstAuthenticator)->assertUnprocessable();
        $this->postJson(self::ENDPOINT . '/registration/options')->assertForbidden();
        $this->assertSame(2, $user->passkeys()->count());
    }

    public function test_a_passkey_creates_a_persisted_browser_session_before_the_user_lock_is_released(): void
    {
        config(['session.driver' => 'database']);
        $user = $this->user('member@example.com');
        $authenticator = $this->enrollAndSignOut($user);
        $this->travel(1)->minutes();
        $oldSession = $this->app['session.store']->getId();
        $challenge = $this->loginChallenge($user->email);
        $assertion = $authenticator->assert($challenge);

        $baseLevel = DB::transactionLevel();
        $sessionInsertLevels = [];
        DB::listen(function (QueryExecuted $query) use (&$sessionInsertLevels): void {
            if (str_starts_with($query->sql, 'insert into') && str_contains($query->sql, 'sessions')) {
                $sessionInsertLevels[] = $query->connection->transactionLevel();
            }
        });
        $response = $this->submitAssertion($challenge, $assertion)->assertOk()->assertJson(['ok' => true]);
        $session = $response->getCookie(config('session.cookie'))->getValue();
        $this->assertNotSame($oldSession, $session);
        $this->assertSame([$baseLevel + 1], $sessionInsertLevels);
        $this->assertDatabaseHas('sessions', ['id' => $session, 'user_id' => $user->id]);
        $this->assertDatabaseHas('passkeys', ['user_id' => $user->id, 'last_used_at' => now()->toDateTimeString()]);
        $this->assertSame(now()->getTimestampMs(), $user->refresh()->last_login_at);

        $this->restartBrowserSession($oldSession);
        $this->submitAssertion($challenge, $assertion)->assertUnprocessable();

        $this->restartBrowserSession($session);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user.id', $user->id);

        $this->app->make(AccountDeletionService::class)->delete($user);
        $this->assertDatabaseMissing('sessions', ['id' => $session]);
        User::withTrashed()->findOrFail($user->id)->restore();
        $this->restartBrowserSession($session);
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('user', null);
    }

    #[DataProvider('invalidAssertions')]
    public function test_passkey_login_rejects_invalid_assertions_and_consumes_their_challenge(string $failure): void
    {
        $user = $this->user('member@example.com');
        $authenticator = $this->enrollAndSignOut($user);
        $other = $this->user('other@example.com');
        $challenge = $this->loginChallenge($failure === 'account' ? $other->email : $user->email);
        $assertion = match ($failure) {
            'origin' => $authenticator->assert($challenge, origin: 'https://elsewhere.example.com'),
            'challenge' => $authenticator->assert(str_repeat('A', 43)),
            'signature' => $authenticator->assert($challenge, signer: new PasskeyAuthenticator($user->id)),
            default => $authenticator->assert($challenge),
        };

        $this->submitAssertion($challenge, $assertion)->assertUnprocessable()
            ->assertJsonPath('message', PasskeyWebAuthn::FAILURE);
        $this->assertDatabaseCount('passkey_challenges', 0);
        $this->submitAssertion($challenge, $authenticator->assert($challenge))->assertUnprocessable();
        $this->assertGuest();
        $this->assertDatabaseHas('passkeys', ['user_id' => $user->id, 'last_used_at' => null]);
    }

    public static function invalidAssertions(): array
    {
        return [
            'wrong account' => ['account'],
            'wrong origin' => ['origin'],
            'wrong challenge' => ['challenge'],
            'invalid signature' => ['signature'],
        ];
    }

    public function test_a_failed_login_does_not_consume_another_tabs_challenge(): void
    {
        $user = $this->user('member@example.com');
        $authenticator = $this->enrollAndSignOut($user);
        $first = $this->loginChallenge($user->email);
        $second = $this->loginChallenge($user->email);

        $this->submitAssertion($first, $authenticator->assert($second))->assertUnprocessable();
        $this->submitAssertion($second, $authenticator->assert($second))->assertOk();
        $this->assertAuthenticatedAs($user);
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

    private function loginChallenge(string $email): string
    {
        return $this->postJson(self::ENDPOINT . '/login/options', ['email' => $email])->assertOk()->json('challenge');
    }

    private function submitAssertion(string $challenge, string $credential): TestResponse
    {
        return $this->postJson(self::ENDPOINT . '/login', compact('challenge', 'credential'));
    }

    private function registerPasskey(string $challenge, PasskeyAuthenticator $authenticator): TestResponse
    {
        return $this->postJson(self::ENDPOINT . '/registration', [
            'challenge' => $challenge,
            'credential' => $authenticator->register($challenge),
        ]);
    }

    private function passwordLogin(User $user): void
    {
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'password123'])->assertOk();
        $this->useSession($this->app['session.store']->getId());
    }

    private function enrollAndSignOut(User $user): PasskeyAuthenticator
    {
        $this->passwordLogin($user);
        $challenge = $this->postJson(self::ENDPOINT . '/registration/options')->assertOk()->json('challenge');
        $authenticator = new PasskeyAuthenticator($user->id);
        $this->registerPasskey($challenge, $authenticator)->assertCreated();
        $this->postJson('/api/auth/logout')->assertOk();
        $this->useSession($this->app['session.store']->getId());

        return $authenticator;
    }

    private function useSession(string $id): void
    {
        $this->withCredentials()->withCookie(config('session.cookie'), $id);
    }

    private function restartBrowserSession(string $id): void
    {
        Auth::forgetGuards();
        $this->app['session']->forgetDrivers();
        $this->app->forgetInstance('session.store');
        $this->useSession($id);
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
