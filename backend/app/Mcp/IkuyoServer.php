<?php

namespace App\Mcp;

use Laravel\Mcp\Server;

class IkuyoServer extends Server
{
    protected string $name = 'Ikuyo';

    protected string $instructions = 'Identify the Ikuyo account connected to ChatGPT.';

    protected array $tools = [WhoAmI::class];
}
