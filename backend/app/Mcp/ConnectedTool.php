<?php

namespace App\Mcp;

use App\Models\User;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Validation\ValidationException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Tool;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

class ConnectedTool extends Tool
{
    /**
     * @param  array<string, mixed>  $descriptor
     */
    public function __construct(private array $descriptor)
    {
        $this->name = $descriptor['name'];
        $this->description = $descriptor['description'];
    }

    public function toArray(): array
    {
        $schemes = [['type' => 'oauth2', 'scopes' => [OAuth::TOOLS_SCOPE]]];

        $descriptor = $this->descriptor;
        $descriptor['inputSchema']['properties'] = (object) $descriptor['inputSchema']['properties'];

        return [...$descriptor, 'securitySchemes' => $schemes, '_meta' => ['securitySchemes' => $schemes]];
    }

    public function handle(Request $request, ToolActions $actions): Response
    {
        $user = $request->user('mcp');
        abort_unless($user instanceof User && $user->tokenCan(OAuth::TOOLS_SCOPE), 403);
        try {
            $arguments = $actions->arguments($request->all(), $this->descriptor['inputSchema']);

            return Response::json($actions->run($user, $this->name, $arguments));
        } catch (ModelNotFoundException) {
            return Response::error('The item is unavailable.');
        } catch (ValidationException|HttpExceptionInterface $error) {
            return Response::error($error->getMessage() ?: 'Ikuyo rejected this request.');
        }
    }
}
