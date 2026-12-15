<?php

namespace App\Mcp;

use Illuminate\Database\Connection;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Laravel\Passport\Client;
use Laravel\Passport\ClientRepository;

class RegisterClient
{
    public function __invoke(Request $request, ClientRepository $clients): JsonResponse
    {
        $redirects = $request->input('redirect_uris');
        if (! is_array($redirects) || ! array_is_list($redirects) || $redirects === [] || count($redirects) > 8) {
            return response()->json(['error' => 'invalid_redirect_uri'], 400);
        }

        $label = null;
        foreach ($redirects as $redirect) {
            $candidate = is_string($redirect) ? RedirectUris::clientLabel($redirect) : null;
            if ($candidate === null || ($label !== null && $candidate !== $label)) {
                return response()->json(['error' => 'invalid_redirect_uri'], 400);
            }
            $label = $candidate;
        }

        $method = $request->input('token_endpoint_auth_method', 'none');
        $confidential = $method !== 'none';
        $native = $label === 'local app';
        $applicationType = $request->input('application_type', $native ? 'native' : 'web');
        $name = $request->input('client_name');
        if (! in_array($method, OAuth::CLIENT_AUTH_METHODS, true)
            || ($native && ($confidential || $applicationType !== 'native'))
            || ! in_array($applicationType, ['web', 'native'], true)
            || ($name !== null && (! is_string($name) || mb_strlen($name) > 100 || preg_match('/\A[^\p{C}]+\z/u', $name) !== 1))) {
            return response()->json(['error' => 'invalid_client_metadata'], 400);
        }

        // Known providers are identified by their callback, not self-reported branding.
        $displayName = match ($label) {
            'ChatGPT', 'Claude', 'Gemini', 'Meta Muse' => $label,
            default => $name === null ? ucfirst($label) : "$name ($label)",
        };
        if (mb_strlen($displayName) > 255) {
            return response()->json(['error' => 'invalid_client_metadata'], 400);
        }

        $redirects = array_values(array_unique($redirects));
        sort($redirects, SORT_STRING);
        // Preserve IDs from single-URI ChatGPT registrations. Confidential clients
        // always get independent credentials, even if they share a callback.
        $key = match (true) {
            $confidential => (string) Str::uuid(),
            $label === 'ChatGPT' && count($redirects) === 1 => $redirects[0],
            default => json_encode([$displayName, $redirects], JSON_THROW_ON_ERROR),
        };
        $client = $this->register($clients, $displayName, $redirects, $confidential, hash('sha256', $key));
        abort_if($client->revoked, 403);

        return response()->json([
            'client_id' => (string) $client->getKey(),
            ...($confidential ? ['client_secret' => $client->plainSecret, 'client_secret_expires_at' => 0] : []),
            'client_name' => $client->name,
            'redirect_uris' => $redirects,
            'grant_types' => ['authorization_code', 'refresh_token'],
            'response_types' => ['code'],
            'token_endpoint_auth_method' => $method,
            'application_type' => $applicationType,
            'scope' => OAuth::SCOPE . ' ' . OAuth::TOOLS_SCOPE,
        ], 201, ['Cache-Control' => 'no-store']);
    }

    /** @param list<string> $redirects */
    private function register(ClientRepository $clients, string $name, array $redirects, bool $confidential, string $hash): Client
    {
        $database = (new Client)->getConnection();

        try {
            return $database->transaction(function () use ($database, $clients, $name, $redirects, $confidential, $hash): Client {
                $existing = $confidential ? null : $this->registered($database, $hash);
                if ($existing) {
                    return $existing;
                }

                $created = $clients->createAuthorizationCodeGrantClient($name, $redirects, confidential: $confidential);
                $database->table('mcp_oauth_clients')->insert(['client_id' => $created->getKey(), 'redirect_hash' => $hash]);

                return $created;
            }, 3);
        } catch (UniqueConstraintViolationException $error) {
            // A concurrent registration for the same public client already won.
            return ($confidential ? null : $this->registered($database, $hash)) ?? throw $error;
        }
    }

    private function registered(Connection $database, string $hash): ?Client
    {
        $id = $database->table('mcp_oauth_clients')->where('redirect_hash', $hash)->value('client_id');

        return $id === null ? null : Client::query()->findOrFail($id);
    }
}
