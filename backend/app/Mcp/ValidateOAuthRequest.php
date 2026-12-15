<?php

namespace App\Mcp;

use Closure;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Laravel\Passport\Client;
use Laravel\Passport\ClientRepository;
use League\OAuth2\Server\RedirectUriValidators\RedirectUriValidator;
use Symfony\Component\HttpFoundation\Response;

class ValidateOAuthRequest
{
    public function __construct(private Connections $connections, private ClientRepository $clients) {}

    public function handle(Request $request, Closure $next): Response
    {
        $authorize = $request->isMethod('GET');
        $input = $authorize ? $request->query() : $request->getPayload()->all();
        $grant = $input['grant_type'] ?? null;

        $basicClient = $authorize ? null : $request->getUser();
        $clientId = $input['client_id'] ?? $basicClient;
        if (! is_string($clientId) || ! OAuth::acceptsClient($clientId)) {
            return response()->json(['error' => 'invalid_client'], 400);
        }
        if ($basicClient !== null && ($basicClient !== $clientId || array_key_exists('client_secret', $input))) {
            return response()->json(['error' => 'invalid_request'], 400);
        }

        // Ikuyo always issues tokens for its sole MCP resource, even when the client omits it.
        if (array_key_exists('resource', $input) && $input['resource'] !== OAuth::url(OAuth::ENDPOINT)) {
            return response()->json(['error' => 'invalid_target'], 400);
        }

        if (! $authorize) {
            if (! in_array($grant, ['authorization_code', 'refresh_token'], true)) {
                return response()->json(['error' => 'unsupported_grant_type'], 400);
            }

            return $this->connections->withClientLock($clientId, function (?Client $client) use ($request, $next): Response {
                if (! $client || $client->revoked) {
                    return response()->json(['error' => 'invalid_client'], 400);
                }

                $response = $next($request);
                if ($response->getStatusCode() >= 400) {
                    throw new HttpResponseException($response);
                }

                return $response;
            });
        }

        if (($input['response_type'] ?? null) !== 'code' || ($input['code_challenge_method'] ?? null) !== 'S256'
            || ! is_string($input['code_challenge'] ?? null) || ! preg_match('/^[A-Za-z0-9_-]{43}$/D', $input['code_challenge'])) {
            return response()->json(['error' => 'invalid_request'], 400);
        }

        $scope = $input['scope'] ?? OAuth::SCOPE;
        $scopes = is_string($scope) ? explode(' ', $scope) : [];
        if (! in_array(OAuth::SCOPE, $scopes, true) || array_diff($scopes, [OAuth::SCOPE, OAuth::TOOLS_SCOPE])) {
            return response()->json(['error' => 'invalid_scope'], 400);
        }

        $client = $this->clients->findActive($clientId);
        if (! $client) {
            return response()->json(['error' => 'invalid_client'], 400);
        }

        $redirects = $client->getAttribute('redirect_uris');
        $callback = $input['redirect_uri'] ?? (count($redirects) === 1 ? $redirects[0] : null);
        if (! is_string($callback) || ! (new RedirectUriValidator($redirects))->validateRedirectUri($callback)
            || (RedirectUris::isLoopback($redirects[0] ?? '') && ! RedirectUris::isLoopback($callback))) {
            return response()->json(['error' => 'invalid_request', 'error_description' => 'Use a registered redirect_uri.'], 400);
        }

        if (! $request->user('web') && ! in_array('none', explode(' ', $request->string('prompt')->toString()), true)) {
            $request->session()->put(OAuth::BROWSER_FLOW, [
                'query' => $input,
                'expires' => now()->addMinutes(10)->timestamp,
            ]);

            return redirect('/login?mcp=1')->header('Cache-Control', 'no-store');
        }

        Consent::clear($request);
        $request->query->set('scope', $scope);
        $request->attributes->set('mcp.oauth_callback', $callback);

        return OAuth::authorizationResponse($next($request), $callback);
    }
}
