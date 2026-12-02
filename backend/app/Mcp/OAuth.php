<?php

namespace App\Mcp;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class OAuth
{
    public const SCOPE = 'mcp:use';

    public const TOOLS_SCOPE = 'mcp:itinerary';

    public const ENDPOINT = '/api/mcp';

    public const RESOURCE_METADATA = '/.well-known/oauth-protected-resource/api/mcp';

    public const AUTHORIZATION_METADATA = '/.well-known/oauth-authorization-server';

    public const BROWSER_FLOW = 'mcp.sign_in';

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
            'token_endpoint_auth_methods_supported' => ['none'],
        ]);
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
