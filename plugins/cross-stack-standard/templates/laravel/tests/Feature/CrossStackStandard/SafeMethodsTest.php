<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/SafeMethodsTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\SafeMethods;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Routing\Route;

/*
 * SEC-002: every GET and HEAD route of the app maps to the index or show action of a controller,
 * because browsers, caches, prefetchers and crawlers send these safe methods without the user's
 * intent (RFC 9110), so a GET that changes state invites request forgery. A web route may also
 * map to create or edit, the form actions of a resource controller; an API route, in the api
 * middleware group or under api/, may not. A closure, an invokable controller and any other
 * action fail. A route whose action lives in a Composer package, the framework's included, is
 * left out, and so is the fallback route. The test reads the routes the app registers when it
 * boots for the tests. A GET route that does change state by design, such as a signed
 * email-verification link, or a read-only action under another name has a dated entry in
 * .cross-stack/allowlists/SEC-002.json that names it as "GET uri", with the URI as route:list
 * shows it; the test also fails on an entry that excuses nothing.
 */
test('[SEC-002] GET and HEAD routes map only to read actions', function () {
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

    expect(SafeMethods::problems(base_path(), $routes))->toBe([]);
});
