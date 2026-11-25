<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use Closure;
use Composer\Autoload\ClassLoader;
use ReflectionClass;
use ReflectionFunction;
use ReflectionFunctionAbstract;
use ReflectionMethod;

/**
 * A route of the app's route table, as the kit's route tests read it from Laravel's router. The
 * package does not load Laravel, so a test hands over what the router knows about each route,
 * with the framework's route object itself, which the gates never read: they pass it back to the
 * test's callbacks when they need to ask the framework about the route.
 *
 * @template-covariant TRoute of object
 */
final class RouteEntry
{
    /**
     * The actions of the framework's own routes that are public by design, the redirects of
     * `Route::redirect()` included: a redirect answers with its fixed destination and reads nothing.
     */
    private const FRAMEWORK_PUBLIC = [
        'Illuminate\Foundation\Http\HealthCheck@__invoke',
        'Laravel\Sanctum\Http\Controllers\CsrfCookieController@show',
        'Illuminate\Broadcasting\BroadcastController@authenticate',
        'Illuminate\Broadcasting\BroadcastController@authenticateUser',
        'Illuminate\Routing\RedirectController@__invoke',
    ];

    /** The methods of a write endpoint. */
    private const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

    /** @var list<string> */
    public readonly array $methods;

    /** @var list<string> */
    private readonly array $declared;

    /** @var list<array{class: string, parameters: list<string>}> */
    private readonly array $middleware;

    /**
     * @param  TRoute  $route  The framework's route.
     * @param  array<mixed>  $methods  Its HTTP methods (`$route->methods()`); a GET route's
     *                                 include HEAD.
     * @param  string  $uri  Its URI as Laravel registers it (`$route->uri()`), without a leading
     *                       slash; the root's is `/`.
     * @param  mixed  $uses  Its action (`$route->getAction('uses')`): `Class@method` for a
     *                       controller method, or a closure.
     * @param  array<mixed>  $declared  The middleware declared for it, by the route, its groups
     *                                  and its controller, before groups and aliases expand
     *                                  (`$route->gatherMiddleware()`).
     * @param  array<mixed>  $stack  The middleware a request to it passes through: the global
     *                               middleware, then its own with groups expanded and aliases
     *                               resolved (`$router->gatherRouteMiddleware($route)`), each a
     *                               class name and any parameters after a colon, or a closure.
     * @param  bool  $fallback  Whether it is the fallback route (`$route->isFallback`), which answers
     *                          the requests no other route matches.
     * @param  ?string  $domain  The domain it is registered for (`$route->getDomain()`), or null when
     *                           it answers on every domain.
     */
    public function __construct(
        public readonly object $route,
        array $methods,
        public readonly string $uri,
        private readonly mixed $uses,
        array $declared,
        array $stack,
        public readonly bool $fallback = false,
        private readonly ?string $domain = null,
    ) {
        $this->methods = array_values(array_map(strtoupper(...), array_filter($methods, is_string(...))));
        $this->declared = array_values(array_filter($declared, is_string(...)));
        $middleware = [];
        foreach (array_filter($stack, is_string(...)) as $entry) {
            $parts = explode(':', $entry, 2);
            $middleware[] = [
                'class' => ltrim($parts[0], '\\'),
                'parameters' => isset($parts[1]) ? explode(',', $parts[1]) : [],
            ];
        }
        $this->middleware = $middleware;
    }

    /**
     * The route's endpoints, each its method and URI as `php artisan route:list` shows them, as in
     * `POST api/v1/login`, with the domain of a route that has one before its URI, as in
     * `GET {account}.example.com/settings`: the form in which allowlist entries and
     * `rules.SEC-005.publicRoutes` name them. A GET route's HEAD is left out, since its GET covers
     * it.
     *
     * @return list<string>
     */
    public function endpoints(): array
    {
        $methods = in_array('GET', $this->methods, true)
            ? array_diff($this->methods, ['HEAD'])
            : $this->methods;
        $uri = $this->domain === null || $this->domain === ''
            ? $this->uri
            : $this->domain.'/'.ltrim($this->uri, '/');

        return array_values(array_map(fn (string $method): string => "{$method} {$uri}", $methods));
    }

    /**
     * The route's write endpoints, those whose method is POST, PUT, PATCH or DELETE, named as
     * {@see endpoints()} names them. The fallback route has none, and neither has a route whose
     * action a Composer package defines: the write gates read only the app's own actions.
     *
     * @return list<string>
     */
    public function writeEndpoints(): array
    {
        $writes = array_values(array_filter(
            $this->endpoints(),
            fn (string $endpoint): bool => in_array(explode(' ', $endpoint, 2)[0], self::WRITE_METHODS, true),
        ));

        return $writes === [] || $this->fallback || $this->inPackage() ? [] : $writes;
    }

    /**
     * Whether the route is an API route: in the `api` middleware group, or under `api/`, where
     * Laravel mounts `routes/api.php`.
     */
    public function isApi(): bool
    {
        return in_array('api', $this->declared, true)
            || $this->uri === 'api'
            || str_starts_with($this->uri, 'api/');
    }

    /**
     * Whether the route is one of the framework's own routes that are public by design: the health
     * route, Sanctum's CSRF cookie, broadcasting authentication and the redirects of
     * `Route::redirect()`, wherever the app mounts them.
     */
    public function isFrameworkPublic(): bool
    {
        return in_array($this->action(), self::FRAMEWORK_PUBLIC, true);
    }

    /** The route's action as Laravel names it: `Class@method`, or `Closure`. */
    public function action(): string
    {
        return is_string($this->uses) ? ltrim($this->uses, '\\') : 'Closure';
    }

    /**
     * Whether the route's action lives in a Composer package, the framework included: its class or
     * closure is defined under a vendor directory that Composer loads classes from.
     */
    public function inPackage(): bool
    {
        $file = $this->actionFile();
        if ($file === null) {
            return false;
        }
        foreach (array_keys(ClassLoader::getRegisteredLoaders()) as $vendor) {
            $vendor = realpath($vendor);
            if ($vendor !== false && str_starts_with($file, $vendor.DIRECTORY_SEPARATOR)) {
                return true;
            }
        }

        return false;
    }

    /**
     * The middleware a request to the route passes through, in order, each with its parameters; a
     * closure is left out.
     *
     * @return list<array{class: string, parameters: list<string>}>
     */
    public function middleware(): array
    {
        return $this->middleware;
    }

    /**
     * The function the route runs: its controller's method or its closure; null when the
     * controller or its method does not exist.
     */
    public function actionFunction(): ?ReflectionFunctionAbstract
    {
        if ($this->uses instanceof Closure) {
            return new ReflectionFunction($this->uses);
        }
        [$class, $method] = array_pad(explode('@', $this->action(), 2), 2, '');

        return $method !== '' && method_exists($class, $method) ? new ReflectionMethod($class, $method) : null;
    }

    /** The file that defines the route's action: its controller's or its closure's. */
    private function actionFile(): ?string
    {
        if ($this->uses instanceof Closure) {
            $file = (new ReflectionFunction($this->uses))->getFileName();
        } else {
            $class = explode('@', $this->action(), 2)[0];
            if (! class_exists($class)) {
                return null;
            }
            $file = (new ReflectionClass($class))->getFileName();
        }

        return $file === false ? null : (realpath($file) ?: $file);
    }
}
