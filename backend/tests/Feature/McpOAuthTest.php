<?php

namespace Tests\Feature;

use App\Mcp\OAuth;
use App\Models\Trip;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Laravel\Passport\Client;
use Laravel\Passport\ClientRepository;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class McpOAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_mcp_is_disabled_by_default_and_can_be_enabled_after_routes_are_loaded(): void
    {
        $this->postJson(OAuth::ENDPOINT, [])->assertNotFound();
        $this->getJson(OAuth::RESOURCE_METADATA)->assertNotFound();
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, [])->assertNotFound();

        config(['ikuyo_mcp.enabled' => true]);

        $this->getJson(OAuth::AUTHORIZATION_METADATA)->assertOk()->assertJsonStructure(['registration_endpoint']);
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, [])->assertBadRequest()->assertJsonPath('error', 'invalid_redirect_uri');
    }

    public function test_disabling_mcp_overrides_a_manually_configured_client(): void
    {
        config(['ikuyo_mcp.enabled' => false, 'ikuyo_mcp.client_id' => (string) Str::uuid()]);

        $this->getJson(OAuth::AUTHORIZATION_METADATA)->assertNotFound();
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, [])->assertNotFound();
    }

    public function test_registration_rejects_invalid_callbacks_and_is_rate_limited(): void
    {
        $this->enableMcp(null);
        foreach ([
            'https://chatgpt.com.evil.example/connector/oauth/demo',
            'http://chatgpt.com/connector/oauth/demo',
            'https://chatgpt.com:443/connector/oauth/demo',
            'https://chatgpt.com/about',
            'https://chatgpt.com/connector/oauth/demo?next=elsewhere',
            'https://chatgpt.com/connector/oauth/demo%2fextra',
            'https://someone@chatgpt.com/connector/oauth/demo',
            'https://chatgpt.com/connector/oauth/demo#extra',
        ] as $redirect) {
            $this->postJson(OAuth::REGISTRATION_ENDPOINT, ['redirect_uris' => [$redirect]])
                ->assertBadRequest()->assertJsonPath('error', 'invalid_redirect_uri');
        }

        $data = ['redirect_uris' => ['https://chatgpt.com/connector_platform_oauth_redirect']];
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, [...$data, 'token_endpoint_auth_method' => 'private_key_jwt'])
            ->assertBadRequest()->assertJsonPath('error', 'invalid_client_metadata');
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, $data)->assertCreated();
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, $data)->assertTooManyRequests();
        $this->assertDatabaseCount('mcp_oauth_clients', 1);
    }

    public function test_registration_preserves_existing_chatgpt_client_ids(): void
    {
        $this->enableMcp(null);
        $callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient('ChatGPT', [$callback], confidential: false);
        DB::table('mcp_oauth_clients')->insert(['client_id' => $client->id, 'redirect_hash' => hash('sha256', $callback)]);

        $this->postJson(OAuth::REGISTRATION_ENDPOINT, ['redirect_uris' => [$callback], 'client_name' => 'Other name'])
            ->assertCreated()->assertJsonPath('client_id', $client->id)->assertJsonPath('client_name', 'ChatGPT');
        $this->assertDatabaseCount('mcp_oauth_clients', 1);
    }

    public function test_registration_keeps_other_hosted_callbacks_opt_in_and_loopback_callbacks_local(): void
    {
        $this->enableMcp(null);
        $callback = 'https://agent.example/oauth/callback';

        foreach ([
            [$callback],
            ['https://oauth-redirect.googleusercontent.com/r/test/extra'],
            ['https://claude.ai/api/mcp/auth_callback', 'https://muse.ai/api/hatch/oauth/callback'],
            ['http://localhost.example:7777/callback'],
            ['http://127.0.0.1:65536/callback'],
            ['http://[::1]:7777//callback'],
            ['http://localhost:7777/oauth/callback?redirect=https://other.example'],
        ] as $redirects) {
            $this->postJson(OAuth::REGISTRATION_ENDPOINT, ['redirect_uris' => $redirects])
                ->assertBadRequest()->assertJsonPath('error', 'invalid_redirect_uri');
        }

        config(['ikuyo_mcp.extra_redirect_uris' => [$callback]]);
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, ['redirect_uris' => [$callback], 'client_name' => 'Travel Agent'])
            ->assertCreated()->assertJsonPath('client_name', 'Travel Agent (agent.example)');
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, [
            'redirect_uris' => ['http://localhost:7777/callback'], 'application_type' => 'web',
        ])->assertBadRequest()->assertJsonPath('error', 'invalid_client_metadata');
        $this->postJson(OAuth::REGISTRATION_ENDPOINT, ['redirect_uris' => ['http://[::1]:7777/callback']])
            ->assertCreated()->assertJsonPath('application_type', 'native');
    }

    /** @return array<string, array{list<string>, string, string, string, string}> */
    public static function agentClients(): array
    {
        return [
            'Claude' => [['https://claude.ai/api/mcp/auth_callback'], 'Claude', 'Claude', 'client_secret_post', '2025-11-25'],
            'Claude Code' => [['http://localhost:52514/callback'], 'Claude Code', 'Claude Code (local app)', 'none', '2025-11-25'],
            'Gemini' => [[
                'https://oauth-redirect.googleusercontent.com/r/connector-id',
                'https://oauth-redirect.googleusercontent.com/a/connector-id',
                'https://oauth-redirect-sandbox.googleusercontent.com/r/connector-id',
                'https://oauth-redirect-sandbox.googleusercontent.com/a/connector-id',
                'https://oauth-redirect-test.googleusercontent.com/r/connector-id',
                'https://oauth-redirect-test.googleusercontent.com/a/connector-id',
            ], 'Gemini', 'Gemini', 'client_secret_post', '2025-11-25'],
            'Gemini CLI' => [['http://127.0.0.1:48324/oauth/callback'], 'Gemini CLI', 'Gemini CLI (local app)', 'none', '2025-06-18'],
            'Meta Muse' => [[
                'https://agent.meta.ai/api/hatch/oauth/callback', 'https://muse.ai/api/hatch/oauth/callback',
            ], 'Muse', 'Meta Muse', 'none', '2025-06-18'],
            'Generic confidential client' => [['https://agent.example/oauth/callback'], 'Travel Agent', 'Travel Agent (agent.example)', 'client_secret_basic', '2025-03-26'],
        ];
    }

    /** @param list<string> $redirects */
    #[DataProvider('agentClients')]
    public function test_agents_can_register_authorize_refresh_and_call_legacy_mcp_tools(array $redirects, string $name, string $label, string $method, string $version): void
    {
        $this->enableMcp(null);
        config(['ikuyo_mcp.extra_redirect_uris' => ['https://agent.example/oauth/callback']]);
        $this->getJson(OAuth::AUTHORIZATION_METADATA)->assertOk()
            ->assertJsonPath('authorization_response_iss_parameter_supported', true)
            ->assertJsonPath('token_endpoint_auth_methods_supported', OAuth::CLIENT_AUTH_METHODS);

        $registration = ['redirect_uris' => $redirects, 'client_name' => $name, 'token_endpoint_auth_method' => $method];
        $client = $this->postJson(OAuth::REGISTRATION_ENDPOINT, $registration)->assertCreated()
            ->assertJsonPath('client_name', $label)->assertJsonPath('token_endpoint_auth_method', $method)->json();
        $this->assertEqualsCanonicalizing($redirects, $client['redirect_uris']);

        $again = $this->postJson(OAuth::REGISTRATION_ENDPOINT, [...$registration, 'redirect_uris' => array_reverse($redirects)])
            ->assertCreated();
        if ($method === 'none') {
            $again->assertJsonPath('client_id', $client['client_id'])->assertJsonMissingPath('client_secret');
        } else {
            $this->assertNotSame($client['client_id'], $again->json('client_id'));
            $this->assertNotSame($client['client_secret'], $again->json('client_secret'));
            $this->assertNotSame($client['client_secret'], Client::query()->findOrFail($client['client_id'])->secret);
        }

        $user = User::factory()->create();
        $this->actingAs($user, 'web');
        $callback = $redirects[0];
        $verifier = str_repeat('b', 64);
        $scopes = $method === 'client_secret_basic' ? [OAuth::SCOPE] : [OAuth::SCOPE, OAuth::TOOLS_SCOPE];
        $query = [
            'client_id' => $client['client_id'], 'redirect_uri' => $callback, 'response_type' => 'code',
            'resource' => OAuth::url(OAuth::ENDPOINT),
            ...(count($scopes) > 1 ? ['scope' => implode(' ', $scopes)] : []),
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256', 'state' => 'agent-state',
        ];
        $this->get('/api/mcp/oauth/authorize?' . http_build_query([...$query, 'redirect_uri' => $callback . '/wrong']))
            ->assertBadRequest()->assertHeaderMissing('Location');
        $this->get('/api/mcp/oauth/authorize?' . http_build_query([...$query, 'code_challenge_method' => 'plain']))
            ->assertBadRequest()->assertJsonPath('error', 'invalid_request');
        $authorizeUrl = '/api/mcp/oauth/authorize?' . http_build_query($query);
        $consent = $this->get($authorizeUrl)->assertRedirectContains('/oauth/consent?flow=');
        parse_str((string) parse_url((string) $consent->headers->get('Location'), PHP_URL_QUERY), $params);
        $details = $this->getJson('/api/mcp/oauth/consent?flow=' . $params['flow'])->assertOk()
            ->assertJsonPath('clientName', $label)->assertJsonPath('scopes', $scopes);
        $approval = $this->post('/api/mcp/oauth/authorize', [
            'flow' => $params['flow'], '_token' => $details->json('csrfToken'), 'auth_token' => $details->json('authToken'),
        ])->assertRedirect();
        $location = $approval->headers->get('Location');
        $this->assertStringStartsWith($callback . '?', $location);
        parse_str((string) parse_url($location, PHP_URL_QUERY), $approved);
        $this->assertSame('https://ikuyo.test', $approved['iss']);
        $this->assertSame('agent-state', $approved['state']);

        $exchange = [
            'grant_type' => 'authorization_code', 'code' => $approved['code'],
            'code_verifier' => $verifier, 'redirect_uri' => $callback,
        ];
        $credentials = match ($method) {
            'client_secret_basic' => [],
            'client_secret_post' => ['client_id' => $client['client_id'], 'client_secret' => $client['client_secret']],
            default => ['client_id' => $client['client_id']],
        };
        $headers = $method === 'client_secret_basic'
            ? ['Authorization' => 'Basic ' . base64_encode($client['client_id'] . ':' . $client['client_secret'])]
            : [];
        if ($method !== 'none') {
            $this->post('/api/mcp/oauth/token', [...$exchange, 'client_id' => $client['client_id'], 'client_secret' => 'wrong'])
                ->assertUnauthorized()->assertJsonPath('error', 'invalid_client');
        }
        $this->post('/api/mcp/oauth/token', [...$exchange, ...$credentials, 'redirect_uri' => $callback . '/wrong'], $headers)
            ->assertBadRequest();
        $issued = $this->post('/api/mcp/oauth/token', [...$exchange, ...$credentials], $headers)->assertOk()->json();

        if ($client['application_type'] === 'native') {
            $silent = $this->get($authorizeUrl . '&prompt=none')->assertRedirect();
            parse_str((string) parse_url((string) $silent->headers->get('Location'), PHP_URL_QUERY), $response);
            $this->assertSame('consent_required', $response['error']);
            $this->assertSame('https://ikuyo.test', $response['iss']);
        }

        $refresh = ['grant_type' => 'refresh_token', 'refresh_token' => $issued['refresh_token'], ...$credentials];
        $refreshed = $this->post('/api/mcp/oauth/token', $refresh, $headers)->assertOk()->json();
        $this->post('/api/mcp/oauth/token', $refresh, $headers)->assertBadRequest()->assertJsonPath('error', 'invalid_grant');

        Auth::forgetGuards();
        $mcpHeaders = ['Authorization' => 'Bearer ' . $refreshed['access_token'], 'Accept' => 'application/json, text/event-stream'];
        $this->postJson(OAuth::ENDPOINT, [
            'jsonrpc' => '2.0', 'id' => 1, 'method' => 'initialize',
            'params' => ['protocolVersion' => $version, 'capabilities' => (object) [], 'clientInfo' => ['name' => $name, 'version' => '1.0']],
        ], $mcpHeaders)->assertOk()->assertJsonPath('result.protocolVersion', $version);
        $mcpHeaders['MCP-Protocol-Version'] = $version;
        $this->postJson(OAuth::ENDPOINT, ['jsonrpc' => '2.0', 'method' => 'notifications/initialized'], $mcpHeaders)->assertAccepted();
        $this->postJson(OAuth::ENDPOINT, ['jsonrpc' => '2.0', 'id' => 2, 'method' => 'tools/list'], $mcpHeaders)
            ->assertOk()->assertJsonPath('result.tools.0.name', 'who_am_i');
        $this->postJson(OAuth::ENDPOINT, [
            'jsonrpc' => '2.0', 'id' => 3, 'method' => 'tools/call', 'params' => ['name' => 'who_am_i'],
        ], $mcpHeaders)->assertOk()->assertJsonPath('result.content.0.text', json_encode(['handle' => $user->handle]));
    }

    /** @return array<string, array{bool, bool}> */
    public static function oauthFlows(): array
    {
        return [
            'pre-registered' => [false, true],
            'automatic registration' => [true, true],
            'submission portal without resource' => [true, false],
        ];
    }

    #[DataProvider('oauthFlows')]
    public function test_chatgpt_can_discover_the_resource_and_use_a_pkce_grant_without_a_browser_session(bool $automatic, bool $includeResource): void
    {
        $user = User::factory()->create([
            'handle' => 'oauth-traveller',
            'password_hash' => Hash::make('oauth-test-password'),
        ]);
        if ($automatic) {
            $this->enableMcp(null);
            $this->getJson(OAuth::AUTHORIZATION_METADATA)->assertOk()
                ->assertJsonPath('registration_endpoint', 'https://ikuyo.test' . OAuth::REGISTRATION_ENDPOINT);
            $registration = ['redirect_uris' => ['https://chatgpt.com/connector/oauth/mock-callback'], 'token_endpoint_auth_method' => 'none'];
            $clientId = $this->postJson(OAuth::REGISTRATION_ENDPOINT, $registration)
                ->assertCreated()->assertJsonMissingPath('client_secret')->json('client_id');
            $this->postJson(OAuth::REGISTRATION_ENDPOINT, $registration)->assertCreated()->assertJsonPath('client_id', $clientId);
            $this->assertDatabaseCount('mcp_oauth_clients', 1);
            $client = Client::query()->findOrFail($clientId);
        } else {
            $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
                'ChatGPT', ['https://chatgpt.com/test-callback'], confidential: false,
            );
            $this->enableMcp($client->id);
            $this->getJson(OAuth::AUTHORIZATION_METADATA)->assertOk()->assertJsonMissingPath('registration_endpoint');
            $this->postJson(OAuth::REGISTRATION_ENDPOINT, [])->assertNotFound();
        }

        $this->getJson(OAuth::RESOURCE_METADATA)
            ->assertOk()
            ->assertJsonPath('resource', 'https://ikuyo.test/api/mcp');
        $this->getJson(OAuth::AUTHORIZATION_METADATA)
            ->assertOk()
            ->assertJsonPath('code_challenge_methods_supported.0', 'S256');
        $this->callMcp('tools/list')
            ->assertUnauthorized()
            ->assertHeader('WWW-Authenticate', 'Bearer error="invalid_token", resource_metadata="https://ikuyo.test/.well-known/oauth-protected-resource/api/mcp", scope="mcp:use mcp:itinerary"');

        $verifier = str_repeat('a', 64);
        $resourceParameter = $includeResource ? ['resource' => OAuth::url(OAuth::ENDPOINT)] : [];
        $query = [
            'client_id' => $client->id,
            'redirect_uri' => $client->redirect_uris[0],
            'response_type' => 'code',
            ...$resourceParameter,
            'scope' => OAuth::SCOPE . ' ' . OAuth::TOOLS_SCOPE,
            'state' => 'oauth-test-state',
            'code_challenge' => rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '='),
            'code_challenge_method' => 'S256',
        ];
        foreach (['https://other.test/mcp', ''] as $invalidResource) {
            $invalidQuery = http_build_query([...$query, 'resource' => $invalidResource], '', '&', PHP_QUERY_RFC3986);
            $this->get('/api/mcp/oauth/authorize?' . $invalidQuery)->assertBadRequest()->assertJsonPath('error', 'invalid_target');
        }
        $authorizeUrl = '/api/mcp/oauth/authorize?' . http_build_query($query, '', '&', PHP_QUERY_RFC3986);
        $this->get($authorizeUrl)->assertRedirect('/login?mcp=1');
        $this->postJson('/api/auth/login', ['email' => $user->email, 'password' => 'oauth-test-password'])->assertOk();
        $this->get('/api/mcp/oauth/resume')->assertRedirect($authorizeUrl);
        $firstConsent = $this->get($authorizeUrl)->assertRedirectContains('/oauth/consent?flow=');
        $currentConsent = $this->get($authorizeUrl)->assertRedirectContains('/oauth/consent?flow=')
            ->assertHeader('X-Frame-Options', 'DENY');
        parse_str((string) parse_url((string) $firstConsent->headers->get('Location'), PHP_URL_QUERY), $first);
        parse_str((string) parse_url((string) $currentConsent->headers->get('Location'), PHP_URL_QUERY), $current);

        $this->getJson('/api/mcp/oauth/consent?flow=' . $first['flow'])->assertForbidden();
        $details = $this->getJson('/api/mcp/oauth/consent?flow=' . $current['flow'])->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('clientName', 'ChatGPT')
            ->assertJsonPath('handle', 'oauth-traveller')
            ->assertJsonPath('scopes', [OAuth::SCOPE, OAuth::TOOLS_SCOPE]);

        $form = ['flow' => $current['flow'], 'auth_token' => $details->json('authToken'), '_token' => $details->json('csrfToken')];
        $this->post('/api/mcp/oauth/authorize', [...$form, 'flow' => $first['flow']])->assertForbidden();
        $approval = $this->post('/api/mcp/oauth/authorize', $form)->assertRedirect();
        $this->getJson('/api/mcp/oauth/consent?flow=' . $current['flow'])->assertForbidden();
        parse_str((string) parse_url((string) $approval->headers->get('Location'), PHP_URL_QUERY), $redirect);
        $this->assertSame('oauth-test-state', $redirect['state']);
        $this->assertSame('https://ikuyo.test', $redirect['iss']);
        $this->assertNotEmpty($redirect['code']);

        $denialPage = $this->get($authorizeUrl)->assertRedirectContains('/oauth/consent?flow=');
        parse_str((string) parse_url((string) $denialPage->headers->get('Location'), PHP_URL_QUERY), $deny);
        $denialDetails = $this->getJson('/api/mcp/oauth/consent?flow=' . $deny['flow'])->assertOk();
        $denial = $this->post('/api/mcp/oauth/authorize', [
            'flow' => $deny['flow'], 'auth_token' => $denialDetails->json('authToken'),
            '_token' => $denialDetails->json('csrfToken'), '_method' => 'DELETE',
        ])->assertRedirect();
        parse_str((string) parse_url((string) $denial->headers->get('Location'), PHP_URL_QUERY), $denied);
        $this->assertSame('access_denied', $denied['error']);
        $this->assertSame('oauth-test-state', $denied['state']);
        $this->assertSame('https://ikuyo.test', $denied['iss']);

        $exchange = [
            'grant_type' => 'authorization_code',
            'client_id' => $client->id,
            'redirect_uri' => $query['redirect_uri'],
            ...$resourceParameter,
            'code' => $redirect['code'],
            'code_verifier' => $verifier,
        ];
        foreach (['https://other.test/mcp', ''] as $invalidResource) {
            $this->post('/api/mcp/oauth/token', [...$exchange, 'resource' => $invalidResource])
                ->assertBadRequest()->assertJsonPath('error', 'invalid_target');
        }
        $this->post('/api/mcp/oauth/token', [...$exchange, 'code_verifier' => str_repeat('z', 64)])
            ->assertBadRequest();
        $issued = $this->post('/api/mcp/oauth/token', $exchange)->assertOk();
        $token = $issued->json('access_token');

        Auth::forgetGuards();
        $this->callMcp('server/discover', bearer: $token)
            ->assertOk()->assertJsonPath('result.supportedVersions.0', '2026-07-28');
        $page = $this->callMcp('tools/list', bearer: $token)
            ->assertOk()
            ->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('result.tools.0.name', 'who_am_i')
            ->assertJsonPath('result.tools.0.securitySchemes.0.scopes.0', 'mcp:use')
            ->json('result');
        $tools = $page['tools'];
        while (isset($page['nextCursor'])) {
            $page = $this->callMcp('tools/list', ['cursor' => $page['nextCursor']], $token)
                ->assertOk()->json('result');
            array_push($tools, ...$page['tools']);
        }
        foreach ($tools as $tool) {
            foreach (['readOnlyHint', 'destructiveHint', 'openWorldHint'] as $hint) {
                $this->assertIsBool($tool['annotations'][$hint] ?? null, "{$tool['name']} {$hint}");
            }
        }
        $annotations = array_column($tools, 'annotations', 'name');
        $this->assertFalse($annotations['who_am_i']['destructiveHint']);
        $this->assertFalse($annotations['who_am_i']['openWorldHint']);
        foreach (['trip-update-sharing', 'trip-update-sections', 'trip-add-member'] as $tool) {
            $this->assertTrue($annotations[$tool]['openWorldHint']);
            $this->assertTrue($annotations[$tool]['destructiveHint']);
        }
        foreach ([
            'account-update-preferences', 'trip-update', 'activity-update', 'accommodation-update',
            'task-list-update', 'task-update', 'expense-update', 'day-plan-update', 'comment-update',
            'trip-update-destinations',
        ] as $tool) {
            $this->assertTrue($annotations[$tool]['destructiveHint'], $tool);
        }
        $this->callMcp('tools/call', ['name' => 'who_am_i'], $token)
            ->assertOk()
            ->assertJsonPath('result.content.0.text', '{"handle":"oauth-traveller"}');

        $profile = $this->callTool('auth-get-current-user', [], $token);
        $this->assertSame(['authenticated', 'handle', 'preferredRegion', 'preferredCurrency', 'preferredTimeZone'], array_keys($profile));
        $preferences = $this->callTool('account-update-preferences', ['region' => 'JP'], $token);
        $this->assertSame('JP', $preferences['user']['preferredRegion']);
        $this->assertArrayNotHasKey('email', $preferences['user']);
        $this->assertArrayNotHasKey('id', $preferences['user']);

        $input = ['title' => 'Kyoto', 'startDate' => '2026-11-01', 'endDate' => '2026-11-02',
            'timeZone' => 'Asia/Tokyo', 'region' => 'JP', 'currency' => 'JPY', 'idempotencyKey' => 'trip-retry'];
        $trip = $this->callTool('trip-create', $input, $token);
        $this->assertTrue($trip['ok']);
        $tripId = $trip['tripId'];
        $retry = $this->callTool('trip-create', $input, $token);
        $this->assertSame($tripId, $retry['tripId']);
        $this->assertTrue($retry['idempotentReplay']);

        $member = User::factory()->create(['handle' => 'review-member']);
        $shared = $this->callTool('trip-add-member', [
            'tripId' => $tripId, 'email' => $member->email, 'role' => 'viewer', 'addToParticipants' => true,
        ], $token);
        $this->assertSame(['handle' => 'review-member'], $shared['result']['user']);
        $updated = $this->callTool('trip-update-member', ['tripId' => $tripId, 'email' => '@review-member', 'role' => 'editor'], $token);
        $this->assertTrue($updated['result']['ok']);
        $this->callMcp('tools/call', ['name' => 'trip-update-member', 'arguments' => [
            'tripId' => $tripId, 'email' => '@oauth-traveller', 'role' => 'viewer',
        ]], $token)->assertOk()->assertJsonPath('result.isError', true);
        $snapshot = $this->callTool('trip-open', ['tripId' => $tripId], $token)['trip'];
        foreach ($snapshot['tripUser'] as $membership) {
            $this->assertArrayNotHasKey('email', $membership['user']);
            $this->assertArrayNotHasKey('id', $membership['user']);
        }
        $participant = collect($snapshot['people'])->firstWhere('handle', 'review-member');
        $this->assertNotEmpty($participant['id']);
        $this->assertArrayNotHasKey('userId', $participant);
        $this->assertSame(1, $participant['accessRole']);
        $sections = $this->callTool('trip-update-sections', [
            'tripId' => $tripId, 'publicShowExpenses' => 'false', 'viewerShowTasks' => 'true',
        ], $token)['result'];
        $this->assertFalse($sections['publicShowExpenses']);
        $this->assertTrue($sections['viewerShowTasks']);
        $this->assertArrayNotHasKey('email', $sections['tripUser'][0]['user']);

        $created = $this->callTool('activity-create', ['tripId' => $tripId, 'title' => 'Temple'], $token);
        $activityId = $created['activityId'];
        $this->assertSame('Temple', $this->callTool('activity-get', ['activityId' => $activityId], $token)['activity']['title']);
        $this->callMcp('tools/call', ['name' => 'activity-delete', 'arguments' => ['activityId' => $activityId]], $token)
            ->assertOk()->assertJsonPath('result.isError', true);
        $this->assertTrue($this->callTool('activity-delete', ['activityId' => $activityId, 'confirmDelete' => 'DELETE'], $token)['ok']);

        $plan = $this->callTool('day-plan-create', ['tripId' => $tripId, 'name' => 'Kyoto day', 'startDate' => '2026-11-01', 'endDate' => '2026-11-01'], $token);
        $this->assertSame('Kyoto day', $this->callTool('day-plan-get', ['dayPlanId' => $plan['dayPlanId']], $token)['macroplan']['name']);
        $this->callMcp('tools/call', ['name' => 'day-plan-create-many', 'arguments' => [
            'tripId' => $tripId,
            'dayPlans' => [['name' => str_repeat('🌏', 256), 'startDate' => '2026-11-01', 'endDate' => '2026-11-01']],
        ]], $token)->assertOk()
            ->assertJsonPath('result.isError', true)
            ->assertJsonPath('result.content.0.text', 'dayPlans[0].name must be 255 characters or fewer.');
        $day = ['startDate' => '2026-11-01', 'endDate' => '2026-11-01'];
        $this->callMcp('tools/call', ['name' => 'day-plan-create-many', 'arguments' => [
            'tripId' => $tripId,
            'dayPlans' => [
                $day + ['name' => 'Fits'],
                $day + ['name' => 'Notes overflow', 'notes' => str_repeat('🌏', 16384)],
            ],
        ]], $token)->assertOk()
            ->assertJsonPath('result.isError', true)
            ->assertJsonPath('result.content.0.text', 'dayPlans[1].notes must fit within 65,535 UTF-8 bytes.');
        $this->assertDatabaseCount('macro_plans', 1);

        $lodging = $this->callTool('accommodation-create', ['tripId' => $tripId, 'name' => 'Kyoto Inn'], $token);
        $this->assertSame('Kyoto Inn', $this->callTool('accommodation-get', ['accommodationId' => $lodging['accommodationId']], $token)['accommodation']['name']);

        $tasks = $this->callTool('task-list-create-with-tasks', [
            'tripId' => $tripId, 'title' => 'Before travel', 'tasks' => [['title' => 'Book rail tickets']],
        ], $token);
        $taskId = $tasks['tasks'][0]['id'];
        $this->assertSame('Book rail tickets', $this->callTool('task-get', ['taskId' => $taskId], $token)['task']['title']);

        $expense = $this->callTool('expense-create', ['tripId' => $tripId, 'title' => 'Train', 'amount' => 1000], $token);
        $expenseId = $expense['expenseId'];
        $this->assertSame('JPY', $this->callTool('expense-get', ['expenseId' => $expenseId], $token)['expense']['currency']);

        $this->exerciseTripFinanceTools($tripId, $participant['id'], $token);
        $this->exerciseDestinationTool($user, $tripId, $token);

        $comment = $this->callTool('comment-add', [
            'tripId' => $tripId, 'objectType' => 'trip', 'objectId' => $tripId, 'content' => 'Pack lightly',
        ], $token);
        $edited = $this->callTool('comment-update', ['commentId' => $comment['commentId'], 'content' => 'Pack a rain jacket'], $token);
        $this->assertSame($comment['commentId'], $edited['id']);
        $this->assertSame('Pack a rain jacket', $edited['content']);
        $this->assertArrayNotHasKey('user_id', $edited);
        $this->assertSame('oauth-traveller', $edited['user']['handle']);
        $this->assertEqualsCanonicalizing(['handle', 'activated'], array_keys($edited['user']));
        $comments = $this->callTool('comment-list', ['tripId' => $tripId], $token)['comments'];
        $this->assertCount(1, $comments);
        $this->assertSame('Pack a rain jacket', $comments[0]['comment'][0]['content']);
        $this->assertSame('oauth-traveller', $comments[0]['comment'][0]['user']['handle']);
        $this->assertArrayNotHasKey('id', $comments[0]['comment'][0]['user']);
        $batch = $this->callTool('activity-create-many', ['tripId' => $tripId, 'activities' => [
            ['title' => 'Museum'], ['title' => 'Other trip', 'tripId' => (string) Str::uuid()],
        ]], $token);
        $this->assertSame(1, $batch['committedCount']);
        $this->assertSame(1, $batch['failedIndex']);

        config(['services.maptiler.key' => 'local-test-key']);
        Http::fake(['api.maptiler.com/*' => Http::response([
            'features' => [['id' => 'place.1', 'text' => 'Kyoto', 'place_name' => 'Kyoto, Japan', 'center' => [135.77, 35.01], 'place_type' => ['municipality']]],
        ])]);
        $this->assertSame('Kyoto, Japan', $this->callTool('place-search', ['query' => 'Kyoto'], $token)['candidates'][0]['place']['label']);

        $trip = Trip::query()->findOrFail($tripId);
        $trip->users()->updateExistingPivot($user->id, ['role' => 2]);
        $this->callMcp('tools/call', ['name' => 'trip-participant-create', 'arguments' => ['tripId' => $tripId, 'name' => 'Forbidden edit']], $token)
            ->assertOk()->assertJsonPath('result.isError', true);
        $this->callMcp('tools/call', ['name' => 'activity-create', 'arguments' => ['tripId' => $tripId, 'title' => 'Viewer edit']], $token)
            ->assertOk()->assertJsonPath('result.isError', true);
        $trip->update(['viewer_show_expenses' => false]);
        $this->callMcp('tools/call', ['name' => 'expense-get', 'arguments' => ['expenseId' => $expenseId]], $token)
            ->assertOk()->assertJsonPath('result.isError', true);
        $trip->users()->detach($user->id);
        $this->callMcp('tools/call', ['name' => 'trip-get', 'arguments' => ['tripId' => $tripId]], $token)
            ->assertOk()->assertJsonPath('result.isError', true);

        $user->delete();
        Auth::forgetGuards();
        $this->callMcp('tools/list', bearer: $token)->assertUnauthorized();
        $this->post('/api/mcp/oauth/token', [
            'grant_type' => 'refresh_token', 'client_id' => $client->id, 'refresh_token' => $issued->json('refresh_token'),
        ])->assertBadRequest()->assertJsonPath('error', 'invalid_grant');
        $user->restore();

        $refreshed = $this->post('/api/mcp/oauth/token', [
            'grant_type' => 'refresh_token',
            'scope' => OAuth::SCOPE,
            'client_id' => $client->id,
            ...$resourceParameter,
            'refresh_token' => $issued->json('refresh_token'),
        ])->assertOk()->json();
        $refreshToken = $refreshed['refresh_token'];
        $refreshed = $refreshed['access_token'];
        Auth::forgetGuards();
        $this->callMcp('tools/list', bearer: $refreshed)->assertOk()->assertJsonCount(1, 'result.tools');

        config(['app.url' => 'https://different-ikuyo.test']);
        Auth::forgetGuards();
        $this->callMcp('tools/list', bearer: $refreshed)->assertUnauthorized();
        config(['app.url' => 'https://ikuyo.test']);

        $this->actingAs($user, 'web')->getJson('/api/users/me/mcp-connections')
            ->assertOk()->assertJsonPath('data.0.scopes', [OAuth::SCOPE]);
        $this->deleteJson('/api/users/me/mcp-connections/' . $client->id)->assertNoContent();
        $this->getJson('/api/users/me/mcp-connections')->assertOk()->assertJsonPath('data', []);
        $this->post('/api/mcp/oauth/token', [
            'grant_type' => 'refresh_token', 'client_id' => $client->id, 'refresh_token' => $refreshToken,
        ])->assertBadRequest()->assertJsonPath('error', 'invalid_grant');
        Auth::forgetGuards();
        $this->callMcp('tools/call', ['name' => 'who_am_i'], $refreshed)->assertUnauthorized();
    }

    private function exerciseTripFinanceTools(string $tripId, string $recipientId, string $token): void
    {
        $personArgs = ['tripId' => $tripId, 'name' => 'Offline traveller', 'idempotencyKey' => 'offline-person'];
        $person = $this->callTool('trip-participant-create', $personArgs, $token);
        $senderId = $person['participantId'];
        $replay = $this->callTool('trip-participant-create', $personArgs, $token);
        $this->assertSame($senderId, $replay['participantId']);
        $this->assertTrue($replay['idempotentReplay']);
        $this->assertDatabaseHas('trip_people', ['id' => $senderId, 'trip_id' => $tripId, 'user_id' => null, 'is_participant' => true]);

        $ledger = ['paidBy' => $recipientId, 'method' => 'equal', 'shares' => [
            ['participantId' => $recipientId], ['participantId' => $senderId],
        ]];
        $original = $this->callTool('expense-create', [
            'tripId' => $tripId, 'title' => 'Split dinner', 'amount' => 2000, 'ledger' => $ledger,
        ], $token);
        $refund = $this->callTool('expense-create', [
            'tripId' => $tripId, 'title' => 'Dinner refund', 'amount' => 400,
            'ledger' => [...$ledger, 'kind' => 'refund', 'refundOf' => $original['expenseId']],
        ], $token);
        $edited = $this->callTool('expense-update', [
            'expenseId' => $refund['expenseId'], 'expectedRevision' => 1, 'amount' => 600, 'ledger' => $ledger,
        ], $token)['expense'];
        $this->assertSame('refund', $edited['ledger']['kind']);
        $this->assertSame($original['expenseId'], $edited['ledger']['refundOf']);
        $this->callMcp('tools/call', ['name' => 'expense-create', 'arguments' => [
            'tripId' => $tripId, 'title' => 'Excess refund', 'amount' => 8000, 'ledger' => [...$ledger, 'refundOf' => $original['expenseId']],
        ]], $token)->assertOk()->assertJsonPath('result.isError', true);

        $paymentArgs = [
            'tripId' => $tripId, 'senderId' => $senderId, 'recipientId' => $recipientId,
            'currency' => 'JPY', 'amountMinor' => '700', 'paidCurrency' => 'SGD', 'paidAmountMinor' => '600',
            'date' => '2026-11-02', 'idempotencyKey' => 'dinner-settlement',
        ];
        $payment = $this->callTool('settlement-record', $paymentArgs, $token);
        $replay = $this->callTool('settlement-record', $paymentArgs, $token);
        $this->assertSame($payment['paymentId'], $replay['paymentId']);
        $this->assertTrue($replay['idempotentReplay']);
        $this->assertDatabaseCount('expense_payments', 1);
        $this->assertDatabaseHas('expense_payments', ['id' => $payment['paymentId'], 'paid_currency' => 'SGD', 'paid_amount_minor' => 600]);

        $void = ['tripId' => $tripId, 'paymentId' => $payment['paymentId']];
        $this->callMcp('tools/call', ['name' => 'settlement-void', 'arguments' => [...$void, 'confirmVoid' => false]], $token)
            ->assertOk()->assertJsonPath('result.isError', true);
        $this->assertDatabaseHas('expense_payments', ['id' => $payment['paymentId'], 'voided_at_ms' => null]);
        $this->assertTrue($this->callTool('settlement-void', [...$void, 'confirmVoid' => true], $token)['ok']);

        $balance = $this->callTool('trip-open', ['tripId' => $tripId], $token)['trip']['expenseLedger'];
        $this->assertTrue($balance['payments'][0]['voided']);
        $this->assertSame('-700', collect($balance['currencies'][0]['balances'])->firstWhere('participantId', $senderId)['amountMinor']);
    }

    private function exerciseDestinationTool(User $user, string $tripId, string $token): void
    {
        $osaka = ['name' => 'Osaka', 'region' => 'JP', 'timeZone' => 'Asia/Tokyo', 'currency' => 'JPY', 'startsAt' => '2026-11-01T16:00+09:00'];
        $nara = [...$osaka, 'name' => 'Nara', 'startsAt' => '2026-11-02T01:00:00.125Z'];
        $args = ['tripId' => $tripId, 'destinations' => [$nara, $osaka], 'idempotencyKey' => 'new-stops'];
        $this->callMcp('tools/call', ['name' => 'trip-update-destinations', 'arguments' => $args], $token)
            ->assertOk()->assertJsonPath('result.isError', true);

        $user->update(['experimental_features' => true]);
        $stops = $this->callTool('trip-update-destinations', $args, $token)['destinations'];
        $this->assertSame(['Osaka', 'Nara'], array_column($stops, 'name'));
        $this->assertSame('16:00', $stops[0]['startsAtTime']);
        $this->assertSame('10:00', $stops[1]['startsAtTime']);
        $this->assertSame(125, $stops[1]['startsAtMs'] % 1000);
        $replay = $this->callTool('trip-update-destinations', $args, $token);
        $this->assertSame($stops, $replay['destinations']);
        $this->assertTrue($replay['idempotentReplay']);

        $user->update(['experimental_features' => false]);
        $reordered = $this->callTool('trip-update-destinations', [
            'tripId' => $tripId, 'destinations' => [
                [...$osaka, 'id' => $stops[0]['id'], 'startsAt' => $nara['startsAt']],
                [...$nara, 'id' => $stops[1]['id'], 'startsAt' => $osaka['startsAt']],
            ],
        ], $token)['destinations'];
        $this->assertSame(array_reverse(array_column($stops, 'id')), array_column($reordered, 'id'));
        $this->assertSame(['Nara', 'Osaka'], array_column($reordered, 'name'));

        $renamed = $this->callTool('trip-update-destinations', [
            'tripId' => $tripId, 'destinations' => [[...$nara, 'id' => $stops[1]['id'], 'name' => 'Nara Park', 'startsAt' => $osaka['startsAt']]],
        ], $token)['destinations'];
        $this->assertSame(['Nara Park', 'Osaka'], array_column($renamed, 'name'));
    }

    private function callTool(string $name, array $input, string $token): array
    {
        $result = $this->callMcp('tools/call', ['name' => $name, 'arguments' => $input], $token)
            ->assertOk()->json('result');
        $this->assertFalse($result['isError'], json_encode($result));

        return json_decode($result['content'][0]['text'], true, flags: JSON_THROW_ON_ERROR);
    }

    private function enableMcp(?string $clientId): void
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
            'ikuyo_mcp.enabled' => $clientId === null ? true : null,
            'passport.private_key' => $private,
            'passport.public_key' => $details['key'],
        ]);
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
