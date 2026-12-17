<?php

declare(strict_types=1);

// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
// Copied to tests/Feature/CrossStackStandard/ServerOwnedFieldsTest.php by
// /cross-stack-standard:adopt and replaced by /cross-stack-standard:upgrade.

use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\ServerOwnedFields;
use Illuminate\Auth\GenericUser;
use Illuminate\Contracts\Auth\Authenticatable;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/*
 * SEC-014: a model that guards only its key, so every other attribute is mass assignable, comes
 * with the rest of the package. The columns the server owns are rules.SEC-014.serverOwnedFields in
 * .cross-stack/standard.json, each with the attribute of the authenticated user that supplies it,
 * as in {"user_id": "id"}. When a concrete Eloquent model under the PSR-4 directories of
 * composer.json has an empty fillable list and guards its key or nothing, or every model is
 * unguarded, the test fails unless the manifest names a server-owned column, the SEC-013 test is in
 * place, every write route passes through the strip middleware (rules.SEC-014.stripMiddleware,
 * App\Http\Middleware\StripServerOwnedFields by default), whose copy on the route removes each
 * field from a request's body, query string and JSON body, and saving a new instance of the model
 * while a user is authenticated stamps each server-owned column its table has from that user. The
 * test runs the migrations to read the tables, and fires the model's saving and creating events
 * without writing a row. A route whose action lives in a Composer package is left out, and so is
 * the fallback route. A route or a model that is not there yet has a dated entry in
 * .cross-stack/allowlists/SEC-014.json that names the route as "METHOD uri" or the model's class;
 * the test also fails on an entry that excuses nothing.
 */
test('[SEC-014] a key-only guarded model has the strip middleware, creating hook and validated writes', function () {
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

    $model = function (string $class): Model {
        $model = new $class;

        return $model instanceof Model ? $model : throw new LogicException("{$class} is not an Eloquent model");
    };
    $migrated = false;

    expect(ServerOwnedFields::problems(
        base_path(),
        $routes,
        function (string $class) use ($model): array {
            $instance = $model($class);

            return [
                'fillable' => $instance->getFillable(),
                'guarded' => $instance->getGuarded(),
                'key' => $instance->getKeyName(),
                'unguarded' => Model::isUnguarded(),
            ];
        },
        function (string $class) use ($model, &$migrated): array {
            $migrated = $migrated || Artisan::call('migrate', ['--force' => true]) === 0;
            $instance = $model($class);

            return $instance->getConnection()->getSchemaBuilder()->getColumnListing($instance->getTable());
        },
        function (string $class, array $attributes) use ($model): array {
            $provider = config('auth.providers.users.model');
            $user = is_string($provider) && class_exists($provider) ? new $provider : null;
            if ($user instanceof Model && $user instanceof Authenticatable) {
                $user->forceFill($attributes);
            } else {
                $user = new GenericUser($attributes);
            }
            $instance = $model($class);
            $fire = new ReflectionMethod($instance, 'fireModelEvent');
            Auth::setUser($user);
            try {
                $fire->invoke($instance, 'saving');
                $fire->invoke($instance, 'creating');
            } finally {
                Auth::forgetUser();
            }

            return $instance->getAttributes();
        },
        function (string $class, array $parameters, array $input): array {
            $reached = [];
            foreach ([
                Request::create('/', 'POST', $input),
                Request::create('/?'.http_build_query($input), 'POST'),
                Request::create('/', 'POST', server: ['CONTENT_TYPE' => 'application/json'], content: (string) json_encode($input)),
            ] as $request) {
                app($class)->handle($request, function (Request $request) use (&$reached): Response {
                    $reached = [...$reached, ...array_keys($request->all()), ...array_keys($request->request->all())];

                    return new Response;
                }, ...$parameters);
            }

            return array_values(array_unique($reached));
        },
    ))->toBe([]);
});
