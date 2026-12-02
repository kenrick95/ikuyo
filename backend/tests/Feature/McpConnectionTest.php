<?php

namespace Tests\Feature;

use App\Mcp\OAuth;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Passport\AuthCode;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\RefreshToken;
use Laravel\Passport\Token;
use Tests\TestCase;

class McpConnectionTest extends TestCase
{
    use RefreshDatabase;

    public function test_account_settings_only_list_and_revoke_the_signed_in_users_mcp_grants(): void
    {
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient('ChatGPT', ['https://chatgpt.com/callback'], confidential: false);
        $user = User::factory()->create();
        $other = User::factory()->create();

        $identity = $this->token($client->id, $user, [OAuth::SCOPE]);
        $renewable = $this->token($client->id, $user, [OAuth::SCOPE, OAuth::TOOLS_SCOPE], expired: true);
        $refresh = RefreshToken::query()->create([
            'id' => Str::random(80), 'access_token_id' => $renewable->id,
            'revoked' => false, 'expires_at' => now()->addDay(),
        ]);
        $anotherUsersToken = $this->token($client->id, $other, [OAuth::SCOPE]);
        $unrelatedToken = $this->token($client->id, $user, ['profile']);
        $pendingCode = AuthCode::query()->create([
            'id' => Str::random(80), 'user_id' => $user->id, 'client_id' => $client->id,
            'scopes' => json_encode([OAuth::SCOPE], JSON_THROW_ON_ERROR),
            'revoked' => false, 'expires_at' => now()->addMinute(),
        ]);

        $endpoint = '/api/users/me/mcp-connections';
        $this->getJson($endpoint)->assertUnauthorized();
        $this->deleteJson($endpoint . '/' . $client->id)->assertUnauthorized();

        $this->actingAs($user, 'web')->getJson($endpoint)->assertOk()
            ->assertExactJson(['data' => [['id' => $client->id, 'name' => 'ChatGPT', 'scopes' => [OAuth::SCOPE, OAuth::TOOLS_SCOPE]]]]);

        $this->deleteJson($endpoint . '/' . $client->id)->assertNoContent();
        $this->deleteJson($endpoint . '/' . $client->id)->assertNoContent();
        $this->getJson($endpoint)->assertOk()->assertExactJson(['data' => []]);

        $this->assertTrue($identity->fresh()->revoked);
        $this->assertTrue($renewable->fresh()->revoked);
        $this->assertTrue($refresh->fresh()->revoked);
        $this->assertTrue($pendingCode->fresh()->revoked);
        $this->assertFalse($anotherUsersToken->fresh()->revoked);
        $this->assertFalse($unrelatedToken->fresh()->revoked);
    }

    /** @param list<string> $scopes */
    private function token(string $clientId, User $user, array $scopes, bool $expired = false): Token
    {
        return Token::query()->create([
            'id' => Str::random(80), 'user_id' => $user->id, 'client_id' => $clientId,
            'scopes' => $scopes, 'revoked' => false,
            'expires_at' => $expired ? now()->subHour() : now()->addHour(),
        ]);
    }
}
