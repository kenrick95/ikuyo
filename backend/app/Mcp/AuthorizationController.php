<?php

namespace App\Mcp;

use Illuminate\Contracts\Auth\Authenticatable;
use Laravel\Passport\Client;
use Laravel\Passport\Http\Controllers\AuthorizationController as PassportAuthorizationController;

class AuthorizationController extends PassportAuthorizationController
{
    protected function hasGrantedScopes(Authenticatable $user, Client $client, array $scopes): bool
    {
        // A different local process may be listening on the port this time.
        return ! RedirectUris::isLoopback($client->getAttribute('redirect_uris')[0] ?? '')
            && parent::hasGrantedScopes($user, $client, $scopes);
    }
}
