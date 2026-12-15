<?php

namespace App\Mcp;

use App\Models\User;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Laravel\Passport\Client;
use Laravel\Passport\Scope;
use Symfony\Component\HttpFoundation\Response;

class Consent
{
    public const PAGE = '/oauth/consent';

    private const SESSION_KEY = 'mcp.consent';

    /** @param array<string, mixed> $parameters */
    public static function begin(array $parameters): RedirectResponse
    {
        $client = $parameters['client'];
        $user = $parameters['user'];
        abort_unless($client instanceof Client && $user instanceof User, 403);

        $flow = Str::random(32);
        request()->session()->put(self::SESSION_KEY, [
            'flow' => $flow,
            'user' => $user->id,
            'clientId' => $client->getKey(),
            'clientName' => $client->name,
            'callback' => request()->attributes->get('mcp.oauth_callback'),
            'scopes' => array_map(fn (Scope $scope): string => $scope->id, $parameters['scopes']),
            'expires' => now()->addMinutes(10)->timestamp,
        ]);

        return redirect(self::PAGE . '?flow=' . $flow);
    }

    public static function clear(Request $request): void
    {
        $request->session()->forget([self::SESSION_KEY, 'authToken', 'authRequest']);
    }

    public function details(Request $request): JsonResponse
    {
        $pending = $this->pending($request, $request->query('flow'));

        return response()->json([
            'clientName' => $pending['clientName'],
            'handle' => $request->user('web')?->handle,
            'scopes' => $pending['scopes'],
            'authToken' => $request->session()->get('authToken'),
            'csrfToken' => $request->session()->token(),
        ], headers: ['Cache-Control' => 'no-store', 'Referrer-Policy' => 'no-referrer']);
    }

    public function handle(Request $request, Closure $next): Response
    {
        $pending = $this->pending($request, $request->input('flow'));
        abort_unless($request->input('auth_token') === $request->session()->get('authToken'), 403,
            'Start a new connection from your app.');
        $request->session()->forget(self::SESSION_KEY);

        $response = $next($request);

        return isset($pending['callback']) ? OAuth::authorizationResponse($response, $pending['callback']) : $response;
    }

    /** @return array<string, mixed> */
    private function pending(Request $request, mixed $flow): array
    {
        $pending = $request->session()->get(self::SESSION_KEY);
        abort_unless(
            is_string($flow) && is_array($pending) && hash_equals($pending['flow'], $flow)
                && $pending['user'] === $request->user('web')?->getAuthIdentifier()
                && OAuth::acceptsClient($pending['clientId'])
                && $pending['expires'] >= now()->timestamp && $request->session()->has(['authToken', 'authRequest']),
            403,
            'Start a new connection from your app.',
        );

        return $pending;
    }
}
