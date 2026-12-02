<?php

namespace App\Mcp;

use Closure;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Laravel\Passport\Client;
use Symfony\Component\HttpFoundation\Response;

class ValidateOAuthRequest
{
    public function __construct(private Connections $connections) {}

    public function handle(Request $request, Closure $next): Response
    {
        $authorize = $request->isMethod('GET');
        $input = $authorize ? $request->query() : $request->request->all();
        $grant = $input['grant_type'] ?? null;

        $clientId = $input['client_id'] ?? null;
        if (! is_string($clientId) || ! OAuth::acceptsClient($clientId)) {
            return response()->json(['error' => 'invalid_client'], 400);
        }

        $resource = $input['resource'] ?? null;
        // A refresh token is already bound to this client and its sole resource.
        if ($resource !== OAuth::url(OAuth::ENDPOINT) && ! ($grant === 'refresh_token' && ! $authorize && $resource === null)) {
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

        $scopes = is_string($input['scope'] ?? null) ? explode(' ', $input['scope']) : [];
        if (! in_array(OAuth::SCOPE, $scopes, true) || array_diff($scopes, [OAuth::SCOPE, OAuth::TOOLS_SCOPE])) {
            return response()->json(['error' => 'invalid_scope'], 400);
        }

        if (! $request->user('web') && ! in_array('none', explode(' ', $request->string('prompt')->toString()), true)) {
            $request->session()->put(OAuth::BROWSER_FLOW, [
                'query' => $input,
                'expires' => now()->addMinutes(10)->timestamp,
            ]);

            return redirect('/login?mcp=1')->header('Cache-Control', 'no-store');
        }

        $user = $request->user('web');
        abort_if($user && ! OAuth::allowsUser($user->getAuthIdentifier()), 403, 'This account is outside the Ikuyo MCP pilot.');

        Consent::clear($request);
        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
