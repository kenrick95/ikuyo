<?php

namespace App\Mcp;

use App\Models\User;
use Closure;
use Illuminate\Database\Eloquent\Builder;
use Laravel\Passport\AuthCode;
use Laravel\Passport\Client;
use Laravel\Passport\RefreshToken;
use Laravel\Passport\Token;

class Connections
{
    /** @return list<array{id: string, name: string, scopes: list<string>}> */
    public function activeFor(User $user): array
    {
        $now = now();
        $tokens = $this->tokensFor($user)
            ->whereHas('client', fn (Builder $query) => $query->where('revoked', false))
            ->where(function (Builder $query) use ($now): void {
                $query->where(fn (Builder $access) => $access->where('revoked', false)->where('expires_at', '>', $now))
                    ->orWhereHas('refreshToken', fn (Builder $refresh) => $refresh->where('revoked', false)->where('expires_at', '>', $now));
            })
            ->with('client:id,name')
            ->get(['client_id', 'scopes']);

        $apps = [];
        foreach ($tokens as $token) {
            $client = $token->client;
            if (! $client) {
                continue;
            }

            $id = (string) $client->getKey();
            $scopes = [...($apps[$id]['scopes'] ?? []), ...$token->scopes];
            $apps[$id] = [
                'id' => $id,
                'name' => $client->name,
                'scopes' => array_values(array_intersect([OAuth::SCOPE, OAuth::TOOLS_SCOPE], $scopes)),
            ];
        }

        return array_values($apps);
    }

    public function revoke(User $user, string $clientId): void
    {
        $this->withClientLock($clientId, function (?Client $client) use ($user, $clientId): void {
            if (! $client) {
                return;
            }

            $tokens = $this->tokensFor($user)->where('client_id', $clientId);
            RefreshToken::query()->whereIn('access_token_id', (clone $tokens)->select('id'))
                ->where('revoked', false)->update(['revoked' => true]);
            $tokens->where('revoked', false)->update(['revoked' => true]);

            // A code approved before this revocation must not restore the connection.
            AuthCode::query()->where('user_id', $user->id)->where('client_id', $clientId)
                ->whereJsonContains('scopes', OAuth::SCOPE)
                ->where('revoked', false)->update(['revoked' => true]);
        });
    }

    /**
     * Serialize token exchanges with revocation on the same OAuth client.
     *
     * @template TResult
     *
     * @param  Closure(?Client): TResult  $operation
     * @return TResult
     */
    public function withClientLock(string $clientId, Closure $operation): mixed
    {
        $client = new Client;

        return $client->getConnection()->transaction(
            fn () => $operation($client->newQuery()->whereKey($clientId)->lockForUpdate()->first()),
            3,
        );
    }

    /** @return Builder<Token> */
    private function tokensFor(User $user): Builder
    {
        return Token::query()->where('user_id', $user->id)->whereJsonContains('scopes', OAuth::SCOPE);
    }
}
