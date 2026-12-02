<?php

namespace App\Mcp;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireEnabled
{
    public function handle(Request $request, Closure $next, ?string $feature = null): Response
    {
        abort_unless($feature === 'registration' ? OAuth::automaticRegistration() : OAuth::enabled(), 404);

        return $next($request);
    }
}
