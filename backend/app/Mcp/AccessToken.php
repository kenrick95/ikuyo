<?php

namespace App\Mcp;

use DateTimeImmutable;
use Laravel\Passport\Bridge\AccessToken as PassportAccessToken;
use Lcobucci\JWT\Encoding\ChainedFormatter;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Signer\Key\InMemory;
use Lcobucci\JWT\Signer\Rsa\Sha256;
use Lcobucci\JWT\Token\Builder;
use League\OAuth2\Server\CryptKeyInterface;
use SensitiveParameter;

class AccessToken extends PassportAccessToken
{
    private CryptKeyInterface $signingKey;

    public function setPrivateKey(#[SensitiveParameter] CryptKeyInterface $privateKey): void
    {
        parent::setPrivateKey($privateKey);
        $this->signingKey = $privateKey;
    }

    public function toString(): string
    {
        $client = $this->getClient()->getIdentifier();
        if ($client !== config('ikuyo_mcp.client_id')) {
            return parent::toString();
        }

        $now = new DateTimeImmutable;
        $key = InMemory::plainText($this->signingKey->getKeyContents(), $this->signingKey->getPassPhrase() ?? '');

        // Passport uses the first audience entry to resolve its OAuth client.
        return Builder::new(new JoseEncoder, ChainedFormatter::default())
            ->permittedFor($client, OAuth::url(OAuth::ENDPOINT))
            ->issuedBy(OAuth::url())
            ->identifiedBy($this->getIdentifier())
            ->issuedAt($now)
            ->canOnlyBeUsedAfter($now)
            ->expiresAt($this->getExpiryDateTime())
            ->relatedTo($this->getUserIdentifier() ?? $client)
            ->withClaim('scopes', $this->getScopes())
            ->getToken(new Sha256, $key)
            ->toString();
    }
}
