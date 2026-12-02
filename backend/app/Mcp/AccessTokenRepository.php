<?php

namespace App\Mcp;

use App\Models\User;
use Laravel\Passport\Bridge\AccessTokenRepository as PassportAccessTokenRepository;
use League\OAuth2\Server\Entities\AccessTokenEntityInterface;
use League\OAuth2\Server\Exception\OAuthServerException;

class AccessTokenRepository extends PassportAccessTokenRepository
{
    public function persistNewAccessToken(AccessTokenEntityInterface $accessTokenEntity): void
    {
        if (OAuth::automaticRegistration() && OAuth::acceptsClient($accessTokenEntity->getClient()->getIdentifier())) {
            $subject = $accessTokenEntity->getUserIdentifier();
            if (! OAuth::allowsUser($subject) || ! User::query()->whereKey($subject)->exists()) {
                throw OAuthServerException::invalidGrant('This account is outside the Ikuyo MCP pilot.');
            }
        }

        parent::persistNewAccessToken($accessTokenEntity);
    }
}
