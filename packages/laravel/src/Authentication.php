<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

/**
 * The SEC-005 gate: every API route requires authentication unless it is public by design, as
 * decision record 0043 decides. A route requires authentication when the middleware a request to
 * it passes through holds an authentication middleware, and a request without credentials gets
 * 401 from its middleware without reaching its action. The authentication middleware are the
 * framework's, each class that implements its `AuthenticatesRequests` contract (the one behind
 * `auth:sanctum` does), and the classes `rules.SEC-005.authMiddleware` names, with their
 * subclasses. Public by design are the framework's own public routes and the endpoints that
 * `rules.SEC-005.publicRoutes` lists.
 */
final class Authentication
{
    public const RULE = 'SEC-005';

    /** The framework's contract of an authentication middleware. */
    public const CONTRACT = 'Illuminate\Contracts\Auth\Middleware\AuthenticatesRequests';

    /** An endpoint of `rules.SEC-005.publicRoutes`, as the manifest schema requires it. */
    private const ENDPOINT = '/^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|QUERY) \S+$/D';

    /** A class of `rules.SEC-005.authMiddleware`, as the manifest schema requires it. */
    private const CLASS_NAME = '/^\\\\?[A-Za-z_][A-Za-z0-9_]*(?:\\\\[A-Za-z_][A-Za-z0-9_]*)*$/D';

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}),
     * then one for each setting that names what the app does not have: a public endpoint that is
     * not an API route without authentication, and an authentication middleware that is not a
     * class. An allowlist entry names an endpoint as {@see RouteEntry::endpoints()} does. The gate
     * also fails when the app has no API route, because a check of an empty route table would
     * pass whatever the routes hold.
     *
     * @template TRoute of object
     *
     * @param  list<RouteEntry<TRoute>>  $routes  The app's route table.
     * @param  callable(TRoute): int  $withoutCredentials  The status of the response a JSON request
     *                                                     without credentials gets from the route's
     *                                                     middleware, or 0 when it reaches the
     *                                                     route's action.
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(
        string $appPath,
        array $routes,
        callable $withoutCredentials,
        ?string $today = null,
    ): array {
        $manifest = Manifest::find($appPath);
        $public = self::publicRoutes($manifest);
        $middleware = self::middleware($manifest);
        $api = array_values(array_filter($routes, fn (RouteEntry $route): bool => $route->isApi()));
        $findings = [];
        // Whether each public endpoint the app has is also authenticated.
        $listed = [];
        foreach ($api as $route) {
            $authenticated = self::authenticated($route, $middleware);
            $status = null;
            foreach ($route->endpoints() as $endpoint) {
                if (in_array($endpoint, $public, true)) {
                    $listed[$endpoint] = $authenticated;
                } elseif ($route->isFrameworkPublic()) {
                    continue;
                } elseif (! $authenticated) {
                    $findings[] = new Finding($endpoint, "{$endpoint} has no authentication middleware");
                } elseif (($status ??= $withoutCredentials($route->route)) !== 401) {
                    $findings[] = new Finding($endpoint, $status === 0
                        ? "{$endpoint} reaches its action without credentials"
                        : "{$endpoint} answers {$status} to a request without credentials, not 401");
                }
            }
        }

        $problems = $manifest->allowlist(self::RULE, $today)->problems($findings);
        $setting = Manifest::PATH.': rules.'.self::RULE;
        foreach ($public as $endpoint) {
            if (! array_key_exists($endpoint, $listed)) {
                $problems[] = "{$setting}.publicRoutes lists {$endpoint}, which is not an API route of the app; remove it";
            } elseif ($listed[$endpoint]) {
                $problems[] = "{$setting}.publicRoutes lists {$endpoint}, which requires authentication; remove it";
            }
        }
        foreach (self::configured($manifest) as $class) {
            if (! class_exists($class) && ! interface_exists($class)) {
                $problems[] = "{$setting}.authMiddleware names {$class}, which is not a class";
            }
        }
        if ($api === []) {
            $problems[] = 'the app registers no API route, in the api middleware group or under api/, so '
                .'routes without authentication cannot be ruled out; the tests must boot the app with its routes';
        }

        return $problems;
    }

    /**
     * The endpoints `rules.SEC-005.publicRoutes` lists as public by design, which SEC-004 leaves
     * out too.
     *
     * @return list<string>
     */
    public static function publicRoutes(Manifest $manifest): array
    {
        return $manifest->ruleStrings(self::RULE, 'publicRoutes', self::ENDPOINT);
    }

    /**
     * The authentication middleware: the framework's contract, and the classes
     * `rules.SEC-005.authMiddleware` names that exist.
     *
     * @return list<string>
     */
    public static function middleware(Manifest $manifest): array
    {
        $classes = array_filter(
            self::configured($manifest),
            fn (string $class): bool => class_exists($class) || interface_exists($class),
        );

        return [self::CONTRACT, ...$classes];
    }

    /**
     * Whether a middleware the route's requests pass through is one of `$middleware`, a subclass of
     * one or a class that implements one.
     *
     * @param  RouteEntry<object>  $route
     * @param  list<string>  $middleware
     */
    public static function authenticated(RouteEntry $route, array $middleware): bool
    {
        foreach ($route->middleware() as ['class' => $class]) {
            foreach ($middleware as $authenticating) {
                if (is_a($class, $authenticating, true)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * The classes `rules.SEC-005.authMiddleware` names, without a leading backslash.
     *
     * @return list<string>
     */
    private static function configured(Manifest $manifest): array
    {
        return array_map(
            fn (string $class): string => ltrim($class, '\\'),
            $manifest->ruleStrings(self::RULE, 'authMiddleware', self::CLASS_NAME),
        );
    }
}
