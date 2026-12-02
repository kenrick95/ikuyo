<?php

namespace App\Mcp;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ValidateConsent
{
    public const SESSION_KEY = 'mcp.consent';

    public function handle(Request $request, Closure $next): Response
    {
        $consent = $request->session()->pull(self::SESSION_KEY);
        abort_unless(
            is_array($consent) && $consent['user'] === $request->user('web')?->getAuthIdentifier()
                && $consent['expires'] >= now()->timestamp,
            403,
            'Start a new connection in ChatGPT.',
        );

        return $next($request);
    }
}
