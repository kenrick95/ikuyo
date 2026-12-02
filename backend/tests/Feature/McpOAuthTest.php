<?php

namespace Tests\Feature;

use App\Mcp\OAuth;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Token;
use Tests\TestCase;

class McpOAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_endpoint_is_disabled_without_a_registered_client(): void
    {
        $this->postJson(OAuth::ENDPOINT, [])->assertNotFound();
        $this->getJson(OAuth::RESOURCE_METADATA)->assertNotFound();
    }

    public function test_chatgpt_can_discover_the_resource_and_use_a_pkce_grant_without_a_browser_session(): void
    {
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
            'ChatGPT', ['https://chatgpt.com/test-callback'], confidential: false,
        );
        $this->enableMcp($client->id);

        $this->getJson(OAuth::RESOURCE_METADATA)
            ->assertOk()
            ->assertJsonPath('resource', 'https://ikuyo.test/api/mcp');
        $this->getJson(OAuth::AUTHORIZATION_METADATA)
            ->assertOk()
            ->assertJsonPath('code_challenge_methods_supported.0', 'S256');
        $this->callMcp('tools/list')
            ->assertUnauthorized()
            ->assertHeader('WWW-Authenticate', 'Bearer error="invalid_token", resource_metadata="https://ikuyo.test/.well-known/oauth-protected-resource/api/mcp", scope="mcp:use"');

        $verifier = str_repeat('a', 64);
        $query = [
            'client_id' => $client->id,
            'redirect_uri' => $client->redirect_uris[0],
            'response_type' => 'code',
            'resource' => OAuth::url(OAuth::ENDPOINT),
            'scope' => OAuth::SCOPE,
            'state' => 'oauth-test-state',
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
        ];
        $authorizeUrl = '/api/mcp/oauth/authorize?' . http_build_query($query);
        $this->get($authorizeUrl)->assertRedirect('/login?mcp=1');
        $user = User::factory()->create([
            'handle' => 'oauth-traveller',
            'password_hash' => Hash::make('oauth-test-password'),
        ]);
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'oauth-test-password'])->assertOk();
        $this->get('/api/mcp/oauth/resume')->assertRedirect($authorizeUrl);
        $this->get($authorizeUrl)->assertOk()->assertSee('oauth-traveller')->assertHeader('X-Frame-Options', 'DENY');
        $approval = $this->post('/api/mcp/oauth/authorize', ['auth_token' => session('authToken')])->assertRedirect();
        parse_str((string) parse_url((string) $approval->headers->get('Location'), PHP_URL_QUERY), $redirect);
        $this->assertSame('oauth-test-state', $redirect['state']);
        $this->assertNotEmpty($redirect['code']);

        $exchange = [
            'grant_type' => 'authorization_code',
            'client_id' => $client->id,
            'redirect_uri' => $query['redirect_uri'],
            'resource' => $query['resource'],
            'code' => $redirect['code'],
            'code_verifier' => $verifier,
        ];
        $this->post('/api/mcp/oauth/token', [...$exchange, 'resource' => 'https://other.test/mcp'])
            ->assertBadRequest()->assertJsonPath('error', 'invalid_target');
        $this->post('/api/mcp/oauth/token', [...$exchange, 'code_verifier' => str_repeat('z', 64)])
            ->assertBadRequest();
        $issued = $this->post('/api/mcp/oauth/token', $exchange)->assertOk();
        $token = $issued->json('access_token');

        Auth::forgetGuards();
        $this->callMcp('server/discover', bearer: $token)
            ->assertOk()->assertJsonPath('result.supportedVersions.0', '2026-07-28');
        $this->callMcp('tools/list', bearer: $token)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonCount(1, 'result.tools')
            ->assertJsonPath('result.tools.0.name', 'who_am_i')
            ->assertJsonPath('result.tools.0.securitySchemes.0.scopes.0', 'mcp:use');
        $this->callMcp('tools/call', ['name' => 'who_am_i'], $token)
            ->assertOk()
            ->assertJsonPath('result.content.0.text', '{"handle":"oauth-traveller"}');

        $refreshed = $this->post('/api/mcp/oauth/token', [
            'grant_type' => 'refresh_token',
            'client_id' => $client->id,
            'resource' => $query['resource'],
            'refresh_token' => $issued->json('refresh_token'),
        ])->assertOk()->json('access_token');
        Auth::forgetGuards();
        $this->callMcp('tools/list', bearer: $refreshed)->assertOk();

        config(['app.url' => 'https://different-ikuyo.test']);
        Auth::forgetGuards();
        $this->callMcp('tools/list', bearer: $refreshed)->assertUnauthorized();
        config(['app.url' => 'https://ikuyo.test']);

        Token::query()->update(['revoked' => true]);
        Auth::forgetGuards();
        $this->callMcp('tools/call', ['name' => 'who_am_i'], $refreshed)->assertUnauthorized();
    }

    private function enableMcp(string $clientId): void
    {
        $key = openssl_pkey_new(['private_key_bits' => 2048]);
        $this->assertNotFalse($key);
        $this->assertTrue(openssl_pkey_export($key, $private));
        $details = openssl_pkey_get_details($key);
        $this->assertIsArray($details);
        config([
            'app.url' => 'https://ikuyo.test',
            'app.key' => 'base64:' . base64_encode(random_bytes(32)),
            'ikuyo_mcp.client_id' => $clientId,
            'passport.private_key' => $private,
            'passport.public_key' => $details['key'],
        ]);

        require base_path('routes/ai.php');
        app('router')->getRoutes()->refreshNameLookups();
    }

    private function callMcp(string $method, array $arguments = [], ?string $bearer = null): TestResponse
    {
        $headers = ['MCP-Protocol-Version' => '2026-07-28', 'Mcp-Method' => $method];
        if ($bearer !== null) {
            $headers['Authorization'] = 'Bearer ' . $bearer;
        }
        if (isset($arguments['name'])) {
            $headers['Mcp-Name'] = $arguments['name'];
        }

        return $this->postJson(OAuth::ENDPOINT, [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => $method,
            'params' => [
                ...$arguments,
                '_meta' => [
                    'io.modelcontextprotocol/protocolVersion' => '2026-07-28',
                    'io.modelcontextprotocol/clientCapabilities' => (object) [],
                ],
            ],
        ], $headers);
    }
}
