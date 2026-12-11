<?php

use App\Http\Middleware\AuditAdminAccess;
use App\Http\Middleware\AuthorizeTripAccess;
use App\Http\Middleware\EnsureAdmin;
use App\Http\Middleware\EnsureTripContentWritable;
use App\Http\Middleware\SerializeAuthMutations;
use App\Http\Middleware\SerializePasskeySignIn;
use App\Http\Middleware\SerializeTripLifecycle;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull;
use Illuminate\Http\Request;
use Illuminate\Session\Middleware\StartSession;
use Sentry\Laravel\Integration;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__ . '/../routes/api.php',
        web: __DIR__ . '/../routes/web.php',
        commands: __DIR__ . '/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prependToPriorityList(StartSession::class, SerializePasskeySignIn::class);

        // Initial auth requests cannot carry a session CSRF token yet.
        // All authenticated mutations remain CSRF-protected.
        $middleware->alias([
            'trip.access' => AuthorizeTripAccess::class,
            'admin' => EnsureAdmin::class,
            'admin.audit' => AuditAdminAccess::class,
            'trip.writable' => EnsureTripContentWritable::class,
            'trip.lifecycle' => SerializeTripLifecycle::class,
            'auth.lifecycle' => SerializeAuthMutations::class,
        ]);

        // The frontend models empty strings as "" (matching InstantDB's required
        // string fields: description, location, ...) and sends `null` only for
        // optional numeric fields. The framework default empty-string→null
        // conversion fights that model and violates NOT NULL text columns
        // (e.g. activities.description/location) on save.
        $middleware->remove(
            ConvertEmptyStringsToNull::class,
        );

        // Retry keys are opaque. Keep the caller's exact value.
        $middleware->trimStrings(except: ['idempotencyKey']);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        Integration::handles($exceptions);

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
