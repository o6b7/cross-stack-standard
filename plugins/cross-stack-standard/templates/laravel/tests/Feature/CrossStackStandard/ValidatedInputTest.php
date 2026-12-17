<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/ValidatedInputTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\ValidatedInput;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Routing\Route;

/*
 * SEC-013: the action of every write route, one that takes POST, PUT, PATCH or DELETE, reads
 * input only with validated() or safe() of its form request, so only validated input reaches a
 * model. It fails a read of raw request input: an input method such as input(), all(), only(),
 * get() or string() on a parameter or property typed with the request or a form request, on
 * request() or on the Request facade; request('name'); a magic property such as $request->name,
 * or $request->request; and $request['name']. The query string (query()), headers, cookies and
 * uploaded files are not read as input. The test reads the action and the closures inside it, not
 * a helper method or a service that the action calls. A route whose action lives in a Composer
 * package is left out, and so is the fallback route. The test reads the routes the app registers
 * when it boots for the tests. An action that still reads raw input has a dated entry in
 * .cross-stack/allowlists/SEC-013.json that names its route as "METHOD uri", with the URI as
 * route:list shows it; the test also fails on an entry that excuses nothing.
 */
test('[SEC-013] write routes read only validated input', function () {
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

    expect(ValidatedInput::problems(base_path(), $routes))->toBe([]);
});
