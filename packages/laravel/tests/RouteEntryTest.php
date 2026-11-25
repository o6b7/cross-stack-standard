<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\RouteEntry;
use PHPUnit\Framework\Assert;

describe('endpoints', function () {
    it('names each method with the URI, and a GET covers its HEAD', function (array $methods, array $endpoints) {
        expect(route($methods, 'api/orders', 'App\OrderController@index')->endpoints())->toBe($endpoints);
    })->with([
        'a GET route' => [['GET', 'HEAD'], ['GET api/orders']],
        'a HEAD route' => [['HEAD'], ['HEAD api/orders']],
        'a POST route' => [['POST'], ['POST api/orders']],
        'any method' => [
            ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'QUERY'],
            ['GET api/orders', 'POST api/orders', 'PUT api/orders', 'PATCH api/orders', 'DELETE api/orders', 'OPTIONS api/orders', 'QUERY api/orders'],
        ],
        'methods in lower case' => [['get', 'head'], ['GET api/orders']],
    ]);

    it('keeps only the methods that are strings', function () {
        $route = new RouteEntry(new stdClass, ['POST', 7, null], 'api/orders', 'App\OrderController@store', [], []);

        expect($route->methods)->toBe(['POST'])
            ->and($route->endpoints())->toBe(['POST api/orders']);
    });
});

describe('endpoints of a route with a domain', function () {
    it('puts the domain before the URI, as route:list shows it', function (?string $domain, string $uri, array $endpoints) {
        expect(route(['GET', 'HEAD', 'POST'], $uri, 'App\SettingsController@index', domain: $domain)->endpoints())
            ->toBe($endpoints);
    })->with([
        'a domain with a parameter' => ['{account}.example.com', 'settings', ['GET {account}.example.com/settings', 'POST {account}.example.com/settings']],
        'the root of a domain' => ['admin.example.com', '/', ['GET admin.example.com/', 'POST admin.example.com/']],
        'no domain' => [null, 'settings', ['GET settings', 'POST settings']],
        'an empty domain' => ['', 'settings', ['GET settings', 'POST settings']],
    ]);

    it('keeps the URI alone for telling API routes from the others', function () {
        expect(route(['GET', 'HEAD'], 'api/orders', 'App\OrderController@index', domain: 'admin.example.com')->isApi())->toBeTrue()
            ->and(route(['GET', 'HEAD'], 'orders', 'App\OrderController@index', domain: 'api.example.com')->isApi())->toBeFalse();
    });
});

describe('fallback', function () {
    it('tells the fallback route from the others, which it is not unless told', function () {
        $fallback = new RouteEntry(new stdClass, ['GET', 'HEAD'], '{fallbackPlaceholder}', fn () => 404, [], [], true);

        expect($fallback->fallback)->toBeTrue()
            ->and(route(['GET', 'HEAD'], '{fallbackPlaceholder}', fn () => 404)->fallback)->toBeFalse();
    });
});

describe('isApi', function () {
    it('tells API routes from the others', function (string $uri, array $declared, bool $api) {
        expect(route(['GET', 'HEAD'], $uri, 'App\OrderController@index', [], $declared)->isApi())->toBe($api);
    })->with([
        'a route under api/' => ['api/orders', ['web'], true],
        'the api prefix itself' => ['api', [], true],
        'a route in the api group under another prefix' => ['v1/orders', ['api', 'auth:sanctum'], true],
        'a web route' => ['orders', ['web'], false],
        'a prefix that only starts with api' => ['apis/orders', [], false],
        'the root' => ['/', [], false],
    ]);

    it('ignores declared middleware that are not names', function () {
        expect(route(['GET', 'HEAD'], 'v1/orders', 'App\OrderController@index', [], [fn () => 'api'])->isApi())
            ->toBeFalse();
    });
});

describe('isFrameworkPublic', function () {
    it('knows the framework\'s own public routes by their actions', function (mixed $uses, bool $public) {
        expect(route(['GET', 'HEAD'], 'api/up', $uses)->isFrameworkPublic())->toBe($public);
    })->with([
        'the health route' => ['Illuminate\Foundation\Http\HealthCheck@__invoke', true],
        'with a leading backslash' => ['\Illuminate\Foundation\Http\HealthCheck@__invoke', true],
        "Sanctum's CSRF cookie" => ['Laravel\Sanctum\Http\Controllers\CsrfCookieController@show', true],
        'broadcasting authentication' => ['Illuminate\Broadcasting\BroadcastController@authenticate', true],
        'user authentication for broadcasting' => ['Illuminate\Broadcasting\BroadcastController@authenticateUser', true],
        'a redirect of Route::redirect()' => ['\Illuminate\Routing\RedirectController@__invoke', true],
        'a view of Route::view()' => ['\Illuminate\Routing\ViewController@__invoke', false],
        'another method of the class' => ['Laravel\Sanctum\Http\Controllers\CsrfCookieController@destroy', false],
        "the app's own health action" => ['App\Http\Controllers\HealthCheck@__invoke', false],
        'a closure' => [fn () => 'ok', false],
    ]);
});

describe('action', function () {
    it('names the action as Laravel does', function () {
        expect(route(['GET', 'HEAD'], 'api/orders', '\App\OrderController@index')->action())->toBe('App\OrderController@index')
            ->and(route(['GET', 'HEAD'], 'api/ping', fn () => 'pong')->action())->toBe('Closure');
    });
});

describe('inPackage', function () {
    it('finds an action that a Composer package defines', function (mixed $uses, bool $inPackage) {
        expect(route(['GET', 'HEAD'], 'api/orders', $uses)->inPackage())->toBe($inPackage);
    })->with([
        "a package's controller method" => [Assert::class.'@assertTrue', true],
        "a closure from a package's method" => [Closure::fromCallable([Assert::class, 'assertTrue']), true],
        "the app's controller method" => [TestRoute::class.'@__construct', false],
        "the app's closure" => [fn () => 'pong', false],
        'a controller that does not exist' => ['App\Missing@index', false],
        'a closure of a function PHP defines' => [Closure::fromCallable('strlen'), false],
    ]);
});

describe('writeEndpoints', function () {
    it('names the endpoints whose method writes', function () {
        expect(route(['GET', 'HEAD', 'POST'], 'api/orders', 'App\OrderController@store')->writeEndpoints())->toBe(['POST api/orders'])
            ->and(route(['PUT', 'PATCH'], 'api/orders/{order}', 'App\OrderController@update')->writeEndpoints())
            ->toBe(['PUT api/orders/{order}', 'PATCH api/orders/{order}'])
            ->and(route(['DELETE'], 'orders/{order}', 'App\OrderController@destroy', domain: 'admin.example.com')->writeEndpoints())
            ->toBe(['DELETE admin.example.com/orders/{order}'])
            ->and(route(['GET', 'HEAD', 'OPTIONS'], 'api/orders', 'App\OrderController@index')->writeEndpoints())->toBe([]);
    });

    it('has none for the fallback route or a route whose action a package defines', function () {
        expect(route(['POST'], '{fallbackPlaceholder}', fn () => 404, fallback: true)->writeEndpoints())->toBe([])
            ->and(route(['POST'], 'api/assert', Assert::class.'@assertTrue')->writeEndpoints())->toBe([])
            ->and(route(['POST'], 'api/ping', fn () => 'pong')->writeEndpoints())->toBe(['POST api/ping']);
    });
});

describe('middleware', function () {
    it('splits each middleware into its class and parameters', function () {
        $route = route(['POST'], 'api/login', 'App\LoginController@__invoke', [
            'Illuminate\Routing\Middleware\ThrottleRequests:login',
            '\Illuminate\Routing\Middleware\ThrottleRequests:60,1',
            'Illuminate\Routing\Middleware\SubstituteBindings',
            'App\Http\Middleware\ApiKey:',
        ]);

        expect($route->middleware())->toBe([
            ['class' => 'Illuminate\Routing\Middleware\ThrottleRequests', 'parameters' => ['login']],
            ['class' => 'Illuminate\Routing\Middleware\ThrottleRequests', 'parameters' => ['60', '1']],
            ['class' => 'Illuminate\Routing\Middleware\SubstituteBindings', 'parameters' => []],
            ['class' => 'App\Http\Middleware\ApiKey', 'parameters' => ['']],
        ]);
    });

    it('leaves out a middleware that is a closure', function () {
        $route = route(['POST'], 'api/login', 'App\LoginController@__invoke', [
            fn () => null,
            'Illuminate\Routing\Middleware\SubstituteBindings',
        ]);

        expect($route->middleware())->toBe([
            ['class' => 'Illuminate\Routing\Middleware\SubstituteBindings', 'parameters' => []],
        ]);
    });
});
