<?php

namespace App\Mcp;

use App\Enums\TripRole;
use App\Models\Trip;
use App\Models\User;
use App\Services\TripAccessService;
use Illuminate\Contracts\Container\Container;
use Illuminate\Http\Request;
use Illuminate\Routing\Middleware\SubstituteBindings;
use Illuminate\Routing\Pipeline;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpKernel\Exception\HttpException;

class ToolApi
{
    public function __construct(private Container $app, private Router $router, private TripAccessService $access) {}

    /**
     * Run a fixed application route with the OAuth principal and the API's
     * access, lifecycle, validation and audit middleware.
     *
     * @param  array<string, mixed>  $input
     * @return array<array-key, mixed>
     */
    public function call(User $user, string $method, string $path, array $input = []): array
    {
        $outer = $this->app->make('request');
        $guard = Auth::getDefaultDriver();
        $request = Request::create(OAuth::url('/api' . $path), $method, $input, server: ['HTTP_ACCEPT' => 'application/json']);
        $route = $this->router->getRoutes()->match($request);
        $request->setRouteResolver(fn () => $route);
        $request->setUserResolver(fn () => $user);
        $web = array_diff($this->router->getMiddlewareGroups()['web'], [SubstituteBindings::class]);
        $middleware = array_values(array_diff($this->router->gatherRouteMiddleware($route), $web));

        try {
            $this->app->instance('request', $request);
            Auth::shouldUse('mcp');
            $response = (new Pipeline($this->app))->send($request)->through($middleware)
                ->then(function (Request $request) use ($route) {
                    $trip = $route->parameter('trip');
                    if ($trip instanceof Trip && ! $request->isMethodSafe()) {
                        // Run under SerializeTripLifecycle's lock. The browser's
                        // WebMCP tools require explicit trip membership.
                        $actor = $request->user();
                        abort_unless($actor instanceof User, 401);

                        $this->requireWrite($actor, $trip, in_array('trip.access:manage', $route->gatherMiddleware(), true));
                    }

                    return $this->router->prepareResponse($request, $route->run());
                });
        } finally {
            Auth::shouldUse($guard);
            $this->app->instance('request', $outer);
        }

        $data = json_decode((string) $response->getContent(), true);
        if ($response->getStatusCode() >= 400) {
            throw new HttpException($response->getStatusCode(), $response->getStatusCode() >= 500
                ? 'Ikuyo could not complete this request.'
                : ($data['message'] ?? 'Ikuyo rejected this request.'));
        }

        return is_array($data) ? $data : [];
    }

    public function requireWrite(User $user, Trip $trip, bool $manage = false): void
    {
        $role = $this->access->role($trip, $user);
        abort_unless($role === TripRole::Owner->value || (! $manage && $role === TripRole::Editor->value),
            403, 'Trip role does not allow this change.');
    }
}
