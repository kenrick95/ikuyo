<?php

namespace App\Mcp;

use Illuminate\Database\Connection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Passport\Client;
use Laravel\Passport\ClientRepository;

class RegisterClient
{
    public function __invoke(Request $request, ClientRepository $clients): JsonResponse
    {
        $redirects = $request->input('redirect_uris');
        $redirect = is_array($redirects) && array_is_list($redirects) && count($redirects) === 1 ? $redirects[0] : null;
        if (! is_string($redirect) || ! preg_match(
            '~\Ahttps://chatgpt\.com/(?:connector_platform_oauth_redirect|connector/oauth/[A-Za-z0-9_-]{1,128})\z~',
            $redirect,
        )) {
            return response()->json(['error' => 'invalid_redirect_uri'], 400);
        }

        if ($request->input('token_endpoint_auth_method', 'none') !== 'none') {
            return response()->json(['error' => 'invalid_client_metadata', 'error_description' => 'Use public-client authentication with PKCE.'], 400);
        }

        $database = (new Client)->getConnection();
        $client = $this->registered($database, $redirect);
        if (! $client) {
            try {
                $client = $database->transaction(function () use ($database, $clients, $redirect): Client {
                    $existing = $this->registered($database, $redirect);
                    if ($existing) {
                        return $existing;
                    }

                    $created = $clients->createAuthorizationCodeGrantClient('ChatGPT', [$redirect], confidential: false);
                    $database->table('mcp_oauth_clients')->insert(['client_id' => $created->getKey(), 'redirect_hash' => hash('sha256', $redirect)]);

                    return $created;
                }, 3);
            } catch (UniqueConstraintViolationException $error) {
                // A concurrent registration for the same callback already won.
                $client = $this->registered($database, $redirect) ?? throw $error;
            }
        }

        abort_if($client->revoked, 403);

        return response()->json([
            'client_id' => (string) $client->getKey(),
            'client_name' => $client->name,
            'redirect_uris' => [$redirect],
            'grant_types' => ['authorization_code', 'refresh_token'],
            'response_types' => ['code'],
            'token_endpoint_auth_method' => 'none',
            'scope' => OAuth::SCOPE . ' ' . OAuth::TOOLS_SCOPE,
        ], 201, ['Cache-Control' => 'no-store']);
    }

    private function registered(Connection $database, string $redirect): ?Client
    {
        $id = $database->table('mcp_oauth_clients')->where('redirect_hash', hash('sha256', $redirect))->value('client_id');

        return $id === null ? null : Client::query()->findOrFail($id);
    }
}
