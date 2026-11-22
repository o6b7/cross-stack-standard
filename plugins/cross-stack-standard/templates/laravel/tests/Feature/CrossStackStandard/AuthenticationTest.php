<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/AuthenticationTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\Authentication;
use CrossStackStandard\Laravel\RouteEntry;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Routing\Pipeline;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Exceptions;

use function Pest\Laravel\withExceptionHandling;

/*
 * SEC-005: every API route, in the api middleware group or under api/, requires authentication,
 * unless it is the framework's own public route (the health route, Sanctum's CSRF cookie,
 * broadcasting authentication, the redirects of Route::redirect()) or rules.SEC-005.publicRoutes
 * in .cross-stack/standard.json lists it as public by design, as "POST api/v1/login", with the URI
 * as route:list shows it. A route requires authentication when a request
 * to it passes an authentication middleware: one that implements the framework's
 * AuthenticatesRequests contract, as the one behind auth:sanctum does, or a class that
 * rules.SEC-005.authMiddleware names. The test then sends a JSON request without credentials
 * through the route's middleware, the global middleware and its own as the router resolves them,
 * and fails unless it gets 401 before the action. It reads the routes the app registers when it
 * boots for the tests, and fails when there is no API route. A route that should require
 * authentication but does not yet has a dated entry in .cross-stack/allowlists/SEC-005.json that
 * names it the same way; the test also fails on an entry that excuses nothing.
 */
test('[SEC-005] every non-public API route requires authentication', function () {
    withExceptionHandling();
    Exceptions::fake();
    $router = app('router');
    $global = app(Kernel::class)->getGlobalMiddleware();
    $routes = array_map(fn (Route $route) => new RouteEntry(
        $route,
        $route->methods(),
        $route->uri(),
        $route->getAction('uses'),
        $route->gatherMiddleware(),
        [...$global, ...$router->gatherRouteMiddleware($route)],
        $route->isFallback,
        $route->getDomain(),
    ), array_values($router->getRoutes()->getRoutes()));

    $withoutCredentials = function (Route $route) use ($router, $global): int {
        $request = Request::create(
            '/'.ltrim($route->uri(), '/'),
            $route->methods()[0],
            server: ['HTTP_ACCEPT' => 'application/json'],
        );
        $route->bind($request);
        $request->setRouteResolver(fn (): Route => $route);
        app()->instance('request', $request);
        $reached = false;
        $response = (new Pipeline(app()))
            ->send($request)
            ->through([...$global, ...$router->gatherRouteMiddleware($route)])
            ->then(function () use (&$reached): Response {
                $reached = true;

                return new Response;
            });

        return $reached ? 0 : $response->getStatusCode();
    };

    expect(Authentication::problems(base_path(), $routes, $withoutCredentials))->toBe([]);
});
