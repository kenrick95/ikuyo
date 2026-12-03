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
        if (OAuth::acceptsClient($accessTokenEntity->getClient()->getIdentifier())) {
            $subject = $accessTokenEntity->getUserIdentifier();
            if ($subject === null || ! User::query()->whereKey($subject)->exists()) {
                throw OAuthServerException::invalidGrant('The Ikuyo account is no longer available.');
            }
        }

        parent::persistNewAccessToken($accessTokenEntity);
    }
}
