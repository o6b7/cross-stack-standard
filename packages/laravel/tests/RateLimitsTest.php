<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\RateLimits;
use CrossStackStandard\Laravel\RouteEntry;

afterEach(fn () => removeProjects());

const THROTTLE = 'Illuminate\Routing\Middleware\ThrottleRequests';

/**
 * The gate's problems for a project whose manifest sets `$settings` as rules.SEC-005 and whose
 * allowlist holds `$allowed`. `$limiters` holds each named limiter's fewest attempts, or a
 * function of the route that returns them.
 *
 * @param  list<RouteEntry<TestRoute>>  $routes
 * @param  array<string, int|Closure(TestRoute): int>  $limiters
 * @param  array<mixed>  $settings
 * @param  list<string>  $allowed
 * @return list<string>
 */
function rateLimitProblems(array $routes, array $limiters = [], array $settings = [], array $allowed = []): array
{
    $files = ['.cross-stack/standard.json' => manifest($settings === [] ? [] : ['rules' => ['SEC-005' => $settings]])];
    if ($allowed !== []) {
        $files['.cross-stack/allowlists/SEC-006.json'] = allowlistOf('SEC-006', ...$allowed);
    }
    $namedLimit = function (TestRoute $route, string $name) use ($limiters): ?int {
        $limit = $limiters[$name] ?? null;

        return $limit instanceof Closure ? $limit($route) : $limit;
    };

    return RateLimits::problems(project($files), $routes, $namedLimit, '2026-11-22');
}

it('passes API routes without authentication behind a throttle that limits them', function (string $middleware) {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [$middleware], ['api']),
    ], ['login' => 5]))->toBe([]);
})->with([
    'a named limiter' => [THROTTLE.':login'],
    'attempts and minutes' => [THROTTLE.':60,1'],
    'the default of 60 attempts' => [THROTTLE],
    'attempts for a guest and for a user' => [THROTTLE.':10|60'],
    'a subclass of the framework middleware' => ['Illuminate\Routing\Middleware\ThrottleRequestsWithRedis:login'],
]);

it('reports each endpoint of an API route that has neither authentication nor a throttle', function () {
    expect(rateLimitProblems([
        route(['GET', 'POST'], 'api/newsletter', 'App\NewsletterController@index', ['App\Http\Middleware\TrimStrings']),
    ]))->toBe([
        'GET api/newsletter has neither authentication nor a rate limit',
        'POST api/newsletter has neither authentication nor a rate limit',
    ]);
});

it('reports limiters that set no limit, unless another throttle sets one', function () {
    expect(rateLimitProblems([
        route(['GET', 'HEAD'], 'api/catalog', 'App\CatalogController@index', [THROTTLE.':api']),
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [THROTTLE.':api', THROTTLE.':login']),
    ], ['api' => PHP_INT_MAX, 'login' => 5]))->toBe([
        'GET api/catalog has no authentication, and its rate limits set no limit, or one whose decay is under one second',
    ]);
});

it('counts a throttle whose decay is under one second as no limit, which the cache never counts', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [THROTTLE.':5,0']),
        route(['POST'], 'api/register', 'App\RegisterController@__invoke', [THROTTLE.':5,0.01']),
        route(['POST'], 'api/reset', 'App\ResetController@__invoke', [THROTTLE.':5,-1']),
        route(['POST'], 'api/verify', 'App\VerifyController@__invoke', [THROTTLE.':5,0.02']),
        route(['POST'], 'api/invite', 'App\InviteController@__invoke', [THROTTLE.':5,0', THROTTLE.':login']),
    ], ['login' => 5]))->toBe([
        'POST api/login has no authentication, and its rate limits set no limit, or one whose decay is under one second',
        'POST api/register has no authentication, and its rate limits set no limit, or one whose decay is under one second',
        'POST api/reset has no authentication, and its rate limits set no limit, or one whose decay is under one second',
    ]);
});

it('reports a decay that is not a number, which fails every request', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [THROTTLE.':5,soon']),
    ]))->toBe([
        'POST api/login gives soon as the decay minutes of its rate limit, which is not a number, so every request to it fails',
    ]);
});

it('reports a throttle that fails every request without credentials, even beside one that limits', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [THROTTLE.':login']),
        route(['POST'], 'api/register', 'App\RegisterController@__invoke', [THROTTLE.':60,1', THROTTLE.':signup']),
        route(['POST'], 'api/reset', 'App\ResetController@__invoke', [THROTTLE.':rate_limit,1']),
        route(['POST'], 'api/verify', 'App\VerifyController@__invoke', [THROTTLE.':verify']),
        route(['POST'], 'api/invite', 'App\InviteController@__invoke', [THROTTLE.':invite,1']),
        route(['POST'], 'api/contact', 'App\ContactController@__invoke', [THROTTLE.':invite|60,1']),
    ], [
        'verify' => fn (TestRoute $route): int => throw new RuntimeException("no user for {$route->name}"),
        'invite' => 5,
    ]))->toBe([
        'POST api/login uses the rate limiter login, which is not defined, so every request to it fails',
        'POST api/register uses the rate limiter signup, which is not defined, so every request to it fails',
        'POST api/reset gives rate_limit as the maximum attempts of its rate limit, which is not a number, so every request to it fails',
        'POST api/verify uses the rate limiter verify, which fails for a request without credentials: no user for POST api/verify',
        'POST api/invite gives invite as the maximum attempts of its rate limit, which is not a number, so every request to it fails',
        'POST api/contact gives invite as the maximum attempts of its rate limit, which is not a number, so every request to it fails',
    ]);
});

it('counts a limiter that answers every request itself as one that lets none through', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke', [THROTTLE.':closed']),
    ], ['closed' => 0]))->toBe([]);
});

it('leaves out authenticated routes, the framework\'s own public routes and web routes', function () {
    expect(rateLimitProblems([
        route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', ['Illuminate\Auth\Middleware\Authenticate:sanctum']),
        route(['GET', 'HEAD'], 'api/reports', 'App\ReportController@index', ['App\Http\Middleware\PartnerKey']),
        route(['GET', 'HEAD'], 'api/up', 'Illuminate\Foundation\Http\HealthCheck@__invoke'),
        route(['GET', 'HEAD'], 'pricing', 'App\PricingController@index', [], ['web']),
    ], settings: ['authMiddleware' => ['App\Http\Middleware\ApiKey']]))->toBe([]);
});

it('still requires a limit on the public routes rules.SEC-005.publicRoutes lists', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/login', 'App\LoginController@__invoke'),
    ], settings: ['publicRoutes' => ['POST api/login']]))->toBe([
        'POST api/login has neither authentication nor a rate limit',
    ]);
});

it('excuses the allowlisted endpoints and reports an entry that excuses nothing', function () {
    expect(rateLimitProblems([
        route(['POST'], 'api/webhooks/payments', 'App\PaymentWebhookController@__invoke'),
    ], allowed: ['POST api/webhooks/payments', 'POST api/webhooks/gone']))->toBe([
        '.cross-stack/allowlists/SEC-006.json: the entry for POST api/webhooks/gone excuses nothing; remove it',
    ]);
});
