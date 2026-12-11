<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Passkey;
use App\Models\User;
use App\Services\BrowserSignIn;
use App\Services\PasskeyWebAuthn;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use ParagonIE\ConstantTime\Base64UrlSafe;

class PasskeyController extends Controller
{
    private const REGISTRATION_FAILED = 'Could not save this passkey. Please try again.';

    public function __construct(private readonly PasskeyWebAuthn $webauthn) {}

    public function loginOptions(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => ['required', 'email', 'max:255']]);
        $options = $this->webauthn->loginOptions();
        // Issue the same options for every email. Credential ownership is checked
        // after the browser returns a discoverable credential.
        $this->rememberOptions($request, 'login', $options, strtolower($data['email']));

        return JsonResponse::fromJsonString($options)->header('Cache-Control', 'no-store');
    }

    public function login(Request $request): JsonResponse
    {
        $flow = $this->takeOptions($request, 'login', PasskeyWebAuthn::FAILURE);
        $credential = $this->webauthn->decodeCredential($this->credentialJson($request), PasskeyWebAuthn::FAILURE);

        $user = DB::transaction(function () use ($credential, $flow): User {
            // Match the email typed on the options request and serialize with account
            // deletion, passkey removal and sign-in counter updates.
            $user = User::where('email', $flow->subject)->lockForUpdate()->first();
            $passkey = $user?->passkeys()->where('credential_hash', hash('sha256', $credential->rawId))->lockForUpdate()->first();
            abort_unless($user && $passkey, 422, PasskeyWebAuthn::FAILURE);

            $record = $this->webauthn->loadRecord($passkey->credential);
            $record = $this->webauthn->verifyLogin($credential, $record, $flow->options);
            $passkey->update([
                'credential' => $this->webauthn->storeRecord($record),
                'last_used_at' => now(),
            ]);
            $user->forceFill(['last_login_at' => now()->getTimestampMs()])->save();

            return $user;
        }, 3);
        BrowserSignIn::start($request, $user);

        return response()->json(['ok' => true]);
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json($this->passkeys($request->user()))->header('Cache-Control', 'no-store');
    }

    public function registrationOptions(Request $request): JsonResponse
    {
        $user = $this->enrollingUser($request);
        $excluded = $user->passkeys()->get()
            ->map(fn (Passkey $passkey) => $this->webauthn->loadRecord($passkey->credential)->getPublicKeyCredentialDescriptor())
            ->all();
        $options = $this->webauthn->registrationOptions($user, $excluded);
        $this->rememberOptions($request, 'registration', $options, $user->id);

        return JsonResponse::fromJsonString($options)->header('Cache-Control', 'no-store');
    }

    public function register(Request $request): JsonResponse
    {
        $flow = $this->takeOptions($request, 'registration', self::REGISTRATION_FAILED);
        $actor = $request->user();
        abort_unless($flow->subject === $actor->id, 422, self::REGISTRATION_FAILED);

        $credential = $this->webauthn->decodeCredential($this->credentialJson($request), self::REGISTRATION_FAILED);
        $record = $this->webauthn->verifyRegistration($credential, $flow->options, self::REGISTRATION_FAILED);
        try {
            DB::transaction(function () use ($actor, $record): void {
                $user = User::whereKey($actor->id)->lockForUpdate()->firstOrFail();
                abort_if(blank($user->email), 422, self::REGISTRATION_FAILED);
                $user->passkeys()->create([
                    'credential_hash' => hash('sha256', $record->publicKeyCredentialId),
                    'credential' => $this->webauthn->storeRecord($record),
                    'name' => 'Passkey',
                    'created_at' => now(),
                ]);
            }, 3);
        } catch (UniqueConstraintViolationException) {
            abort(422, 'This passkey is already registered.');
        }

        return response()->json($this->passkeys($actor), 201);
    }

    public function rename(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['name' => ['required', 'string', 'max:80']]);
        $user = $request->user();
        $user->passkeys()->findOrFail($id)->update(['name' => $data['name']]);

        return response()->json($this->passkeys($user));
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $user->passkeys()->findOrFail($id)->delete();

        return response()->json($this->passkeys($user));
    }

    private function enrollingUser(Request $request): User
    {
        $user = $request->user();
        abort_unless($user->email && BrowserSignIn::isRecent($request, $user), 403,
            'Sign out and sign in again to add a passkey.');

        return $user;
    }

    private function credentialJson(Request $request): string
    {
        return $request->validate(['credential' => ['required', 'string', 'max:32768', 'json']])['credential'];
    }

    private function rememberOptions(Request $request, string $kind, string $options, string $subject): void
    {
        /** @var array{challenge: string} $publicKey */
        $publicKey = json_decode($options, true, flags: JSON_THROW_ON_ERROR);
        DB::table('passkey_challenges')->where('expires_at', '<=', now()->timestamp)->delete();
        DB::table('passkey_challenges')->insert([
            'key' => $this->challengeKey($request, $kind, $publicKey['challenge']),
            'options' => $options,
            'subject' => $subject,
            'expires_at' => now()->addMinutes(3)->timestamp,
        ]);
    }

    /** @return object{options: string, subject: string, expires_at: int} */
    private function takeOptions(Request $request, string $kind, string $failure): object
    {
        $challenge = $request->validate(['challenge' => ['required', 'string', 'size:43']])['challenge'];
        $key = $this->challengeKey($request, $kind, $challenge);
        $flow = DB::transaction(function () use ($key): ?object {
            $query = DB::table('passkey_challenges')->where('key', $key);
            $flow = $query->lockForUpdate()->first();
            if ($flow) {
                $query->delete();
            }

            return $flow;
        }, 3);
        // Consume the challenge before verification so a failure cannot restore it.
        abort_unless($flow && $flow->expires_at > now()->timestamp, 422, $failure);

        return $flow;
    }

    private function challengeKey(Request $request, string $kind, string $challenge): string
    {
        return hash('sha256', $kind . ':' . $request->session()->getId() . ':' . $challenge);
    }

    /** @return array{rpId: string, userId: string, data: list<array{id: int, credentialId: string, name: string, createdAt: string, lastUsedAt: ?string}>} */
    private function passkeys(User $user): array
    {
        return [
            'rpId' => $this->webauthn->rpId,
            'userId' => Base64UrlSafe::encodeUnpadded($user->id),
            'data' => $user->passkeys()->orderBy('id')->get()->map(fn (Passkey $passkey) => [
                'id' => $passkey->id,
                'credentialId' => Base64UrlSafe::encodeUnpadded($this->webauthn->loadRecord($passkey->credential)->publicKeyCredentialId),
                'name' => $passkey->name,
                'createdAt' => $passkey->created_at->toISOString(),
                'lastUsedAt' => $passkey->last_used_at?->toISOString(),
            ])->values()->all(),
        ];
    }
}
