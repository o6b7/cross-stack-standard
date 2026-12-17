<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/PolicyAbilitiesTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\PolicyAbilities;
use CrossStackStandard\Laravel\RouteEntry;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Gate;

/*
 * SEC-004: every API route, in the api middleware group or under api/, resolves to a policy
 * ability that the policy of its model defines, unless it is the framework's own public route or
 * rules.SEC-005.publicRoutes in .cross-stack/standard.json lists it as public by design. A route's
 * abilities are those its middleware checks (the can middleware, ->can() and the #[Authorize]
 * attribute), those its action checks with the Gate facade, $this->authorize() or a user's can(),
 * and those the authorize() of a form request its action takes checks. Each ability is named in
 * the source, and one with no model, such as one Gate::define() declares, has no policy and fails.
 * When the model is a class, the authenticated user, or a route parameter that its action or
 * Route::model() binds to a model, that model's policy must define the ability's method; a model
 * the source does not state, such as one a repository returns, cannot be checked and passes. A
 * route whose action lives in a Composer package is left out, and so is the fallback route. The
 * test reads the routes the app registers when it boots for the tests. A route that has no policy
 * ability yet has a dated entry in
 * .cross-stack/allowlists/SEC-004.json that names it as "METHOD uri", with the URI as route:list
 * shows it; the test also fails on an entry that excuses nothing.
 */
test('[SEC-004] every non-public API route resolves to an existing policy ability', function () {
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
    $provider = config('auth.guards.'.config('auth.defaults.guard').'.provider');
    $userModel = config("auth.providers.{$provider}.model");

    expect(PolicyAbilities::problems(
        base_path(),
        $routes,
        fn (string $class): ?object => Gate::getPolicyFor($class),
        is_string($userModel) ? $userModel : null,
        fn (string $parameter): ?string => PolicyAbilities::explicitBinding($router->getBindingCallback($parameter)),
    ))->toBe([]);
});
