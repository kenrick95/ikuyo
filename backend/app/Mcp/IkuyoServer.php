<?php

namespace App\Mcp;

use App\Models\User;
use Laravel\Mcp\Server;
use Laravel\Mcp\Server\Contracts\Transport;

class IkuyoServer extends Server
{
    protected string $name = 'Ikuyo';

    protected string $instructions = 'Manage the connected Ikuyo account and its trips. Pass explicit trip IDs to trip tools. Ask for confirmation before deleting anything.';

    protected array $tools = [WhoAmI::class];

    public function __construct(Transport $transport)
    {
        parent::__construct($transport);

        $user = request()->user('mcp');
        if ($user instanceof User && $user->tokenCan(OAuth::TOOLS_SCOPE)) {
            foreach (json_decode((string) file_get_contents(resource_path('mcp/tools.json')), true, flags: JSON_THROW_ON_ERROR) as $descriptor) {
                $this->tools[] = new ConnectedTool($descriptor);
            }
        }
    }
}
