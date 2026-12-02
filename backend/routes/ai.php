<?php

use App\Mcp\Authenticate;
use App\Mcp\Consent;
use App\Mcp\IkuyoServer;
use App\Mcp\OAuth;
use App\Mcp\RegisterClient;
use App\Mcp\RequireEnabled;
use App\Mcp\ValidateOAuthRequest;
use Illuminate\Support\Facades\Route;
use Laravel\Mcp\Facades\Mcp;
use Laravel\Mcp\Server\Middleware\AddWwwAuthenticateHeader;
use Laravel\Passport\Http\Controllers\AccessTokenController;
use Laravel\Passport\Http\Controllers\ApproveAuthorizationController;
use Laravel\Passport\Http\Controllers\AuthorizationController;
use Laravel\Passport\Http\Controllers\DenyAuthorizationController;

// Evaluate the feature flags on each request, including when routes are cached.
Route::middleware(RequireEnabled::class)->group(function (): void {
    Mcp::web(OAuth::ENDPOINT, IkuyoServer::class)->middleware([Authenticate::class, 'throttle:ikuyo-mcp'])
        ->withoutMiddleware(AddWwwAuthenticateHeader::class);

    Route::get(OAuth::RESOURCE_METADATA, [OAuth::class, 'resourceMetadata']);
    Route::get(OAuth::AUTHORIZATION_METADATA, [OAuth::class, 'authorizationMetadata']);

    Route::prefix('/api/mcp/oauth')->middleware('throttle:30,1,ikuyo-mcp-oauth')->group(function (): void {
        Route::post('/token', [AccessTokenController::class, 'issueToken'])->middleware(ValidateOAuthRequest::class);

        Route::middleware('web')->group(function (): void {
            Route::get('/authorize', [AuthorizationController::class, 'authorize'])->middleware(ValidateOAuthRequest::class)->name('passport.authorizations.authorize');
            Route::get('/resume', [OAuth::class, 'resume']);

            Route::get('/consent', [Consent::class, 'details'])->middleware('auth:web');
            Route::middleware(['auth:web', Consent::class])->group(function (): void {
                Route::post('/authorize', [ApproveAuthorizationController::class, 'approve'])->name('passport.authorizations.approve');
                Route::delete('/authorize', [DenyAuthorizationController::class, 'deny'])->name('passport.authorizations.deny');
            });
        });
    });
});

Route::post(OAuth::REGISTRATION_ENDPOINT, RegisterClient::class)
    ->middleware([RequireEnabled::class . ':registration', 'throttle:mcp-registration']);
