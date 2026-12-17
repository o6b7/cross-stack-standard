<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/RateLimitsTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\RateLimits;
use CrossStackStandard\Laravel\RouteEntry;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\RateLimiter;
use Symfony\Component\HttpFoundation\Response;

/*
 * SEC-006: every API route without authentication, as the SEC-005 test tells them apart, passes
 * a request without credentials through a middleware derived from the framework's
 * ThrottleRequests, such as throttle:login, that limits it. The test resolves each such
 * middleware as the framework does: a named limiter through the RateLimiter, called with a
 * request without credentials to the route, and otherwise the number of attempts the middleware
 * names. It fails when a route has no such middleware, when its limits set no limit, as
 * Limit::none() does, or decay in under one second, for which the framework keeps no count, and
 * when the middleware names a limiter that is not defined, which fails every request to the
 * route. The framework's own public routes are left out, and the public routes of
 * rules.SEC-005.publicRoutes are not. A route that is not rate-limited yet has a dated entry in
 * .cross-stack/allowlists/SEC-006.json that names it as "METHOD uri", with the URI as
 * route:list shows it; the test also fails on an entry that excuses nothing.
 */
test('[SEC-006] every unauthenticated API route is rate-limited', function () {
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

    $namedLimit = function (Route $route, string $name): ?int {
        $limiter = RateLimiter::limiter($name);
        if ($limiter === null) {
            return null;
        }
        $request = Request::create('/'.ltrim($route->uri(), '/'), $route->methods()[0]);
        $route->bind($request);
        $request->setRouteResolver(fn (): Route => $route);
        $limits = $limiter($request);
        // A limiter that answers with a response of its own lets no request through.
        if ($limits instanceof Response) {
            return 0;
        }

        return Collection::wrap($limits)
            ->reject(fn (Limit $limit): bool => $limit->decaySeconds < 1)
            ->min(fn (Limit $limit): int => $limit->maxAttempts) ?? PHP_INT_MAX;
    };

    expect(RateLimits::problems(base_path(), $routes, $namedLimit))->toBe([]);
});
