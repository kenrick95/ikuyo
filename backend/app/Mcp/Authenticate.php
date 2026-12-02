<?php

namespace App\Mcp;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Laravel\Passport\AccessToken;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Token\Parser;
use Lcobucci\JWT\UnencryptedToken;
use Symfony\Component\HttpFoundation\Response;

class Authenticate
{
    public function handle(Request $request, Closure $next): Response
    {
        $bearer = $request->bearerToken();
        $user = $bearer !== null ? $request->user('mcp') : null;
        $token = $user instanceof User ? $user->token() : null;

        if (! $token instanceof AccessToken || ! OAuth::acceptsClient($token->oauth_client_id) || $bearer === null) {
            return $this->challenge('invalid_token', 401);
        }

        if (! OAuth::allowsUser($user?->getAuthIdentifier())) {
            return $this->challenge('invalid_token', 401);
        }

        // Passport has already verified the signature, expiry and revocation.
        $jwt = (new Parser(new JoseEncoder))->parse($bearer);
        if (! $jwt instanceof UnencryptedToken) {
            return $this->challenge('invalid_token', 401);
        }

        $claims = $jwt->claims();
        if ($claims->get('iss') !== OAuth::url()
            || ! in_array(OAuth::url(OAuth::ENDPOINT), (array) $claims->get('aud'), true)) {
            return $this->challenge('invalid_token', 401);
        }

        if (! in_array(OAuth::SCOPE, $token->oauth_scopes, true)) {
            return $this->challenge('insufficient_scope', 403);
        }

        $response = $next($request);
        $response->headers->set('Cache-Control', 'no-store');

        return $response;
    }

    private function challenge(string $error, int $status): Response
    {
        return response()->json(['error' => $error], $status, [
            'Cache-Control' => 'no-store',
            'WWW-Authenticate' => sprintf(
                'Bearer error="%s", resource_metadata="%s", scope="%s"',
                $error,
                OAuth::url(OAuth::RESOURCE_METADATA),
                OAuth::SCOPE . ' ' . OAuth::TOOLS_SCOPE,
            ),
        ]);
    }
}
