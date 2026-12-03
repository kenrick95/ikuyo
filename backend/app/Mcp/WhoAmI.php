<?php

namespace App\Mcp;

use App\Models\User;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsOpenWorld;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('who_am_i')]
#[Description('Get the handle of the Ikuyo account connected to ChatGPT.')]
#[IsReadOnly]
#[IsDestructive(false)]
#[IsOpenWorld(false)]
class WhoAmI extends Tool
{
    public function handle(Request $request): Response
    {
        $user = $request->user('mcp');
        abort_unless($user instanceof User, 401);

        return Response::json(['handle' => $user->handle]);
    }

    public function toArray(): array
    {
        $schemes = [['type' => 'oauth2', 'scopes' => [OAuth::SCOPE]]];
        $this->setMeta('securitySchemes', $schemes);

        return [...parent::toArray(), 'securitySchemes' => $schemes];
    }
}
