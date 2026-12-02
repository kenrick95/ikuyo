<?php

namespace App\Mcp;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ValidateOAuthRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        $authorize = $request->isMethod('GET');
        $input = $authorize ? $request->query() : $request->request->all();
        $grant = $input['grant_type'] ?? null;

        if (($input['client_id'] ?? null) !== config('ikuyo_mcp.client_id')) {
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

            return $next($request);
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

        $response = $next($request);
        if ($response->isSuccessful() && $request->session()->has('authToken')) {
            $request->session()->put(ValidateConsent::SESSION_KEY, [
                'user' => $request->user('web')?->getAuthIdentifier(),
                'expires' => now()->addMinutes(10)->timestamp,
            ]);
        }
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }
}
