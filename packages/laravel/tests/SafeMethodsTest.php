<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\SafeMethods;
use PHPUnit\Framework\Assert;

afterEach(fn () => removeProjects());

/**
 * The gate's problems for a project whose allowlist holds `$allowed`.
 *
 * @param  list<RouteEntry<TestRoute>>  $routes
 * @param  list<string>  $allowed
 * @return list<string>
 */
function safeMethodProblems(array $routes, array $allowed = []): array
{
    $files = ['.cross-stack/standard.json' => manifest()];
    if ($allowed !== []) {
        $files['.cross-stack/allowlists/SEC-002.json'] = allowlistOf('SEC-002', ...$allowed);
    }

    return SafeMethods::problems(project($files), $routes, '2026-11-22');
}

it('passes GET routes to index and show, and other methods to any action', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index'),
        route(['GET', 'HEAD'], 'api/orders/{order}', '\App\OrderController@show'),
        route(['GET', 'HEAD'], 'api/invoices', 'App\InvoiceController@Index'),
        route(['POST'], 'api/orders', 'App\OrderController@store'),
        route(['DELETE'], 'api/orders/{order}', 'App\OrderController@destroy'),
        route(['POST'], 'api/orders/{order}/submit', 'App\SubmitOrderController@__invoke'),
    ]))->toBe([]);
});

it('reports a GET or HEAD route to any other action', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'api/orders/{order}/export', 'App\OrderController@export'),
        route(['GET', 'HEAD'], 'api/ping', fn () => 'pong'),
        route(['GET', 'HEAD'], 'dashboard', 'App\DashboardController@__invoke', [], ['web']),
        route(['HEAD'], 'api/orders/{order}/archive', 'App\OrderController@archive'),
    ]))->toBe([
        'GET api/orders/{order}/export maps to App\OrderController@export, not to index or show',
        'GET api/ping maps to a closure, not to index or show',
        'GET dashboard maps to App\DashboardController@__invoke, not to index, create, show or edit',
        'HEAD api/orders/{order}/archive maps to App\OrderController@archive, not to index or show',
    ]);
});

it('lets a web route map to create or edit, the form actions of a resource, and an API route not', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'orders/create', 'App\OrderController@create', [], ['web']),
        route(['GET', 'HEAD'], 'orders/{order}/edit', 'App\OrderController@Edit', [], ['web']),
        route(['GET', 'HEAD'], 'api/orders/create', 'App\Api\OrderController@create', [], ['api']),
        route(['GET', 'HEAD'], 'v1/orders/{order}/edit', 'App\Api\OrderController@edit', [], ['api']),
    ]))->toBe([
        'GET api/orders/create maps to App\Api\OrderController@create, not to index or show',
        'GET v1/orders/{order}/edit maps to App\Api\OrderController@edit, not to index or show',
    ]);
});

it('names a route with a domain with it, so an entry for that route excuses no other', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'reports/export', 'App\ReportController@export', [], ['web'], domain: 'admin.example.com'),
        route(['GET', 'HEAD'], 'reports/export', 'App\ReportController@export', [], ['web']),
    ], ['GET admin.example.com/reports/export']))->toBe([
        'GET reports/export maps to App\ReportController@export, not to index, create, show or edit',
    ]);
});

it('leaves out the fallback route, which answers the requests no other route matches', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], '{fallbackPlaceholder}', fn () => 404, [], ['web'], fallback: true),
        route(['GET', 'HEAD'], 'api/{fallbackPlaceholder}', 'App\MissingRouteController@__invoke', [], ['api'], fallback: true),
    ]))->toBe([]);
});

it('reports only the GET of a route that serves several methods', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], 'api/sync', 'App\SyncController@store'),
    ]))->toBe([
        'GET api/sync maps to App\SyncController@store, not to index or show',
    ]);
});

it('leaves out routes whose action a Composer package defines', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'up', Assert::class.'@assertTrue'),
        route(['GET', 'HEAD'], 'storage/{path}', Closure::fromCallable([Assert::class, 'assertTrue'])),
    ]))->toBe([]);
});

it('excuses the allowlisted endpoints and reports an entry that excuses nothing', function () {
    expect(safeMethodProblems([
        route(['GET', 'HEAD'], 'api/email/verify/{id}/{hash}', 'App\VerifyEmailController@__invoke'),
    ], ['GET api/email/verify/{id}/{hash}', 'GET api/logout']))->toBe([
        '.cross-stack/allowlists/SEC-002.json: the entry for GET api/logout excuses nothing; remove it',
    ]);
});
