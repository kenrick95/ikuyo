<?php

namespace App\Mcp;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Laravel\Passport\Client;
use Symfony\Component\HttpFoundation\Response;

class OAuth
{
    public const SCOPE = 'mcp:use';

    public const TOOLS_SCOPE = 'mcp:itinerary';

    public const CLIENT_AUTH_METHODS = ['none', 'client_secret_post', 'client_secret_basic'];

    public const ENDPOINT = '/api/mcp';

    public const REGISTRATION_ENDPOINT = '/api/mcp/oauth/register';

    public const RESOURCE_METADATA = '/.well-known/oauth-protected-resource/api/mcp';

    public const AUTHORIZATION_METADATA = '/.well-known/oauth-authorization-server';

    public const BROWSER_FLOW = 'mcp.sign_in';

    public static function enabled(): bool
    {
        return config('ikuyo_mcp.enabled') === null
            ? filled(config('ikuyo_mcp.client_id'))
            : self::automaticRegistration();
    }

    public static function automaticRegistration(): bool
    {
        return config('ikuyo_mcp.enabled') === true;
    }

    public static function acceptsClient(mixed $clientId): bool
    {
        if (! is_string($clientId) || $clientId === '') {
            return false;
        }

        return $clientId === config('ikuyo_mcp.client_id')
            || (self::automaticRegistration() && Str::isUuid($clientId) && (new Client)->getConnection()->table('mcp_oauth_clients')
                ->where('client_id', $clientId)->exists());
    }

    public static function url(string $path = ''): string
    {
        return rtrim((string) config('app.url'), '/') . $path;
    }

    public function resourceMetadata(): JsonResponse
    {
        return response()->json([
            'resource' => self::url(self::ENDPOINT),
            'authorization_servers' => [self::url()],
            'scopes_supported' => [self::SCOPE, self::TOOLS_SCOPE],
        ]);
    }

    public function authorizationMetadata(): JsonResponse
    {
        return response()->json([
            'issuer' => self::url(),
            'authorization_endpoint' => self::url('/api/mcp/oauth/authorize'),
            'token_endpoint' => self::url('/api/mcp/oauth/token'),
            'response_types_supported' => ['code'],
            'grant_types_supported' => ['authorization_code', 'refresh_token'],
            'code_challenge_methods_supported' => ['S256'],
            'scopes_supported' => [self::SCOPE, self::TOOLS_SCOPE],
            'token_endpoint_auth_methods_supported' => self::CLIENT_AUTH_METHODS,
            'authorization_response_iss_parameter_supported' => true,
            ...(self::automaticRegistration() ? ['registration_endpoint' => self::url(self::REGISTRATION_ENDPOINT)] : []),
        ]);
    }

    public static function authorizationResponse(Response $response, string $callback): Response
    {
        $response->headers->set('Cache-Control', 'no-store');

        $location = $response->headers->get('Location');
        $prefix = $callback . (str_contains($callback, '?') ? '&' : '?');
        if ($response->isRedirection() && $location !== null && str_starts_with($location, $prefix)) {
            parse_str(substr($location, strlen($prefix)), $parameters);
            if (isset($parameters['code']) || isset($parameters['error'])) {
                $response->headers->set('Location', $location . '&iss=' . rawurlencode(self::url()));
            }
        }

        return $response;
    }

    public function resume(Request $request): RedirectResponse
    {
        $flow = $request->session()->pull(self::BROWSER_FLOW);

        if (! $request->user('web') || ! is_array($flow) || $flow['expires'] < now()->timestamp) {
            return redirect('/trip');
        }

        return redirect('/api/mcp/oauth/authorize?' . http_build_query($flow['query'], '', '&', PHP_QUERY_RFC3986))
            ->header('Cache-Control', 'no-store');
    }
}
