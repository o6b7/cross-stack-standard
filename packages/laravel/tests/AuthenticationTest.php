<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\Authentication;
use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\Manifest;
use CrossStackStandard\Laravel\RouteEntry;

afterEach(fn () => removeProjects());

const SANCTUM = 'Illuminate\Auth\Middleware\Authenticate:sanctum';

/**
 * The gate's problems for a project whose manifest sets `$settings` as rules.SEC-005 and whose
 * allowlist holds `$allowed`. A route answers a request without credentials with 401, or with its
 * status in `$statuses`, by the name of its stand-in route.
 *
 * @param  list<RouteEntry<TestRoute>>  $routes
 * @param  array<mixed>  $settings
 * @param  list<string>  $allowed
 * @param  array<string, int>  $statuses
 * @return list<string>
 */
function authenticationProblems(array $routes, array $settings = [], array $allowed = [], array $statuses = []): array
{
    $files = ['.cross-stack/standard.json' => manifest($settings === [] ? [] : ['rules' => ['SEC-005' => $settings]])];
    if ($allowed !== []) {
        $files['.cross-stack/allowlists/SEC-005.json'] = allowlistOf('SEC-005', ...$allowed);
    }

    return Authentication::problems(
        project($files),
        $routes,
        fn (TestRoute $route): int => $statuses[$route->name] ?? 401,
        '2026-11-22',
    );
}

it('passes API routes behind an authentication middleware that answer 401 without credentials', function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', [SANCTUM], ['api', 'auth:sanctum']),
        route(['POST'], 'api/orders', 'App\OrderController@store', ['App\Http\Middleware\TrimStrings', SANCTUM]),
        route(['GET', 'HEAD'], 'dashboard', 'App\DashboardController@index', [], ['web']),
    ]))->toBe([]);
});

it('reports each endpoint of an API route without an authentication middleware', function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'api/ping', fn () => 'pong', [], ['api']),
        route(['GET', 'POST'], 'api/orders', 'App\OrderController@index', [
            'App\Http\Middleware\TrimStrings',
            'Illuminate\Routing\Middleware\ThrottleRequests:api',
        ]),
        route(['GET', 'HEAD'], 'orders', 'App\OrderController@index'),
    ]))->toBe([
        'GET api/ping has no authentication middleware',
        'GET api/orders has no authentication middleware',
        'POST api/orders has no authentication middleware',
    ]);
});

it('reports a route whose middleware let a request without credentials through, or answer it otherwise', function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'api/me', 'App\MeController@show', [SANCTUM]),
        route(['PUT', 'PATCH'], 'api/orders/{order}', 'App\OrderController@update', [SANCTUM]),
        route(['DELETE'], 'api/orders/{order}', 'App\OrderController@destroy', [SANCTUM]),
    ], statuses: ['GET api/me' => 0, 'PUT api/orders/{order}' => 302, 'DELETE api/orders/{order}' => 403]))->toBe([
        'GET api/me reaches its action without credentials',
        'PUT api/orders/{order} answers 302 to a request without credentials, not 401',
        'PATCH api/orders/{order} answers 302 to a request without credentials, not 401',
        'DELETE api/orders/{order} answers 403 to a request without credentials, not 401',
    ]);
});

it('asks the framework about each authenticated API route once, and about no other route', function () {
    $root = project(['.cross-stack/standard.json' => manifest(['rules' => ['SEC-005' => ['publicRoutes' => ['POST api/login']]]])]);
    $asked = [];
    $routes = [
        route(['PUT', 'PATCH'], 'api/orders/{order}', 'App\OrderController@update', [SANCTUM]),
        route(['POST'], 'api/login', 'App\LoginController@__invoke'),
        route(['GET', 'HEAD'], 'api/ping', fn () => 'pong'),
        route(['GET', 'HEAD'], 'api/up', 'Illuminate\Foundation\Http\HealthCheck@__invoke'),
        route(['GET', 'HEAD'], 'dashboard', 'App\DashboardController@index', [SANCTUM]),
    ];

    Authentication::problems($root, $routes, function (TestRoute $route) use (&$asked): int {
        $asked[] = $route->name;

        return 401;
    }, '2026-11-22');

    expect($asked)->toBe(['PUT api/orders/{order}']);
});

it("leaves out the framework's own public routes, wherever the app mounts them", function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'api/health', 'Illuminate\Foundation\Http\HealthCheck@__invoke', [], ['api']),
        route(['GET', 'HEAD'], 'api/sanctum/csrf-cookie', 'Laravel\Sanctum\Http\Controllers\CsrfCookieController@show'),
        route(['GET', 'POST', 'HEAD'], 'api/broadcasting/auth', '\Illuminate\Broadcasting\BroadcastController@authenticate'),
        route(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'QUERY'], 'api/.well-known/change-password', '\Illuminate\Routing\RedirectController@__invoke'),
        route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', [SANCTUM]),
    ]))->toBe([]);
});

describe('rules.SEC-005.publicRoutes', function () {
    it('lets the endpoints it lists go without authentication', function () {
        expect(authenticationProblems([
            route(['POST'], 'api/login', 'App\LoginController@__invoke'),
            route(['GET', 'HEAD'], 'api/status', 'App\StatusController@show'),
            route(['QUERY'], 'api/search', 'App\SearchController@index'),
            route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', [SANCTUM]),
        ], ['publicRoutes' => ['POST api/login', 'GET api/status', 'QUERY api/search']]))->toBe([]);
    });

    it('covers only the endpoints it lists', function () {
        expect(authenticationProblems([
            route(['GET', 'POST'], 'api/newsletter', 'App\NewsletterController@index'),
        ], ['publicRoutes' => ['GET api/newsletter']]))->toBe([
            'POST api/newsletter has no authentication middleware',
        ]);
    });

    it('reports an endpoint that is not an API route without authentication', function () {
        expect(authenticationProblems([
            route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', [SANCTUM]),
            route(['GET', 'HEAD'], 'pricing', 'App\PricingController@index'),
        ], ['publicRoutes' => ['POST api/logout', 'GET pricing', 'GET api/orders']]))->toBe([
            '.cross-stack/standard.json: rules.SEC-005.publicRoutes lists POST api/logout, which is not an API route of the app; remove it',
            '.cross-stack/standard.json: rules.SEC-005.publicRoutes lists GET pricing, which is not an API route of the app; remove it',
            '.cross-stack/standard.json: rules.SEC-005.publicRoutes lists GET api/orders, which requires authentication; remove it',
        ]);
    });
});

describe('rules.SEC-005.authMiddleware', function () {
    it('adds the classes it names, and their subclasses, to the authentication middleware', function () {
        expect(authenticationProblems([
            route(['GET', 'HEAD'], 'api/reports', 'App\ReportController@index', ['App\Http\Middleware\ApiKey']),
            route(['GET', 'HEAD'], 'api/feeds', 'App\FeedController@index', ['App\Http\Middleware\PartnerKey']),
        ], ['authMiddleware' => ['\App\Http\Middleware\ApiKey']]))->toBe([]);
    });

    it('reports a class that does not exist and counts nothing for it', function () {
        expect(authenticationProblems([
            route(['GET', 'HEAD'], 'api/reports', 'App\ReportController@index', ['App\Http\Middleware\Missing']),
        ], ['authMiddleware' => ['App\Http\Middleware\Missing']]))->toBe([
            'GET api/reports has no authentication middleware',
            '.cross-stack/standard.json: rules.SEC-005.authMiddleware names App\Http\Middleware\Missing, which is not a class',
        ]);
    });

    it('lists the framework contract first, then the classes that exist', function () {
        $root = project(['.cross-stack/standard.json' => manifest(['rules' => ['SEC-005' => [
            'authMiddleware' => ['App\Http\Middleware\Missing', '\App\Http\Middleware\ApiKey'],
        ]]])]);

        expect(Authentication::middleware(Manifest::load($root)))->toBe([
            'Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests',
            'App\Http\Middleware\ApiKey',
        ]);
    });

    it('fails on a setting the schema refuses', function (array $settings) {
        expect(fn () => authenticationProblems([], $settings))->toThrow(ConfigurationError::class);
    })->with([
        'an alias for a class' => [['authMiddleware' => ['auth:sanctum']]],
        'a public route in lower case' => [['publicRoutes' => ['post api/login']]],
        'a public route without a URI' => [['publicRoutes' => ['POST']]],
    ]);
});

it('excuses the allowlisted endpoints and reports an entry that excuses nothing', function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'api/ping', fn () => 'pong'),
        route(['GET', 'HEAD'], 'api/me', 'App\MeController@show', [SANCTUM]),
    ], allowed: ['GET api/ping', 'GET api/me', 'GET api/gone'], statuses: ['GET api/me' => 0]))->toBe([
        '.cross-stack/allowlists/SEC-005.json: the entry for GET api/gone excuses nothing; remove it',
    ]);
});

it('fails when the app has no API route, which would pass any route table', function () {
    expect(authenticationProblems([
        route(['GET', 'HEAD'], 'up', 'Illuminate\Foundation\Http\HealthCheck@__invoke'),
        route(['GET', 'HEAD'], 'dashboard', 'App\DashboardController@index', [], ['web']),
    ]))->toBe([
        'the app registers no API route, in the api middleware group or under api/, so routes without '
            .'authentication cannot be ruled out; the tests must boot the app with its routes',
    ]);
});
