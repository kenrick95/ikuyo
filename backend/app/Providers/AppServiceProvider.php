<?php

namespace App\Providers;

use App\Mcp\AccessToken;
use App\Mcp\AccessTokenRepository;
use App\Mcp\AuthorizationController;
use App\Mcp\Consent;
use App\Mcp\OAuth;
use App\Models\Accommodation;
use App\Models\Activity;
use App\Models\Comment;
use App\Models\CommentGroup;
use App\Models\CommentGroupObject;
use App\Models\Expense;
use App\Models\MacroPlan;
use App\Models\Task;
use App\Models\TaskList;
use App\Models\Trip;
use App\Models\TripUser;
use App\Models\User;
use App\Observers\SyncableObserver;
use App\Observers\TaskReminderObserver;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Contracts\Auth\StatefulGuard;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Laravel\Passport\Bridge\AccessTokenRepository as PassportAccessTokenRepository;
use Laravel\Passport\Passport;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        Passport::ignoreRoutes();
        $this->app->bind(PassportAccessTokenRepository::class, AccessTokenRepository::class);
        $this->app->when(AuthorizationController::class)->needs(StatefulGuard::class)->give(fn () => Auth::guard('web'));
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        $this->ensureStorageDirectories();

        Passport::tokensCan([OAuth::SCOPE => 'Read your account handle', OAuth::TOOLS_SCOPE => 'Read and manage your trips and account preferences']);
        Passport::useAccessTokenEntity(AccessToken::class);
        Passport::tokensExpireIn(new \DateInterval('PT1H'));
        Passport::refreshTokensExpireIn(new \DateInterval('P30D'));
        Passport::authorizationView(Consent::begin(...));
        RateLimiter::for('attachment-upload', fn (Request $request): array => [
            Limit::perMinute(10)->by('ip:' . $request->ip()),
            Limit::perDay(20)->by('user:' . $request->user()->id),
        ]);
        RateLimiter::for('attachment-download', fn (Request $request): array => [
            Limit::perMinute(20)->by('ip:' . $request->ip()),
            Limit::perDay(100)->by('user:' . $request->user()->id),
        ]);
        RateLimiter::for('mcp-registration', fn (Request $request): array => [
            Limit::perMinute(10)->by('ip:' . $request->ip()),
            Limit::perDay(200)->by('registration'),
        ]);
        RateLimiter::for('ikuyo-mcp', function (Request $request): Limit {
            $actor = $request->bearerToken() !== null ? $request->user('mcp') : null;

            return Limit::perMinute(60)->by($actor ? 'user:' . $actor->getAuthIdentifier() : 'ip:' . $request->ip());
        });

        foreach ([User::class, Trip::class, TripUser::class, Activity::class, Accommodation::class, MacroPlan::class, Expense::class, TaskList::class, Task::class, CommentGroup::class, CommentGroupObject::class, Comment::class] as $model) {
            $model::observe(SyncableObserver::class);
        }
        Task::observe(TaskReminderObserver::class);
    }

    /**
     * On shared hosting the storage/framework dirs may be absent or unwritable
     * after deploy. The Blade compiler needs storage/framework/views to compile
     * mail/Blade templates (else it throws "Please provide a valid cache path")
     * and sessions/cache need their dirs too. Create + chmod them if missing.
     */
    private function ensureStorageDirectories(): void
    {
        $base = storage_path('framework');
        foreach (['views', 'cache/data', 'sessions'] as $dir) {
            $path = $base . '/' . $dir;
            try {
                if (! is_dir($path)) {
                    if (! @mkdir($path, 0775, true) && ! is_dir($path)) {
                        continue; // not fatal; other dirs may still work
                    }
                }
                @chmod($path, 0775);
            } catch (\Throwable $e) {
                // Never let storage dir provisioning crash the app.
            }
        }
    }
}
