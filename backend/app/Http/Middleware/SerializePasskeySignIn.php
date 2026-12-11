<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\Response;

class SerializePasskeySignIn
{
    public function handle(Request $request, Closure $next): Response
    {
        // Wrap StartSession so the verified user's lock stays held until
        // the database session is saved. Account deletion takes the same lock.
        return DB::transaction(fn () => $next($request));
    }
}
