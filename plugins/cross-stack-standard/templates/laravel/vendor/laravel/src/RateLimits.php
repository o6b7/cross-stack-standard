<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use Throwable;

/**
 * The SEC-006 gate: every API route without authentication, as the SEC-005 gate tells them apart,
 * passes a request without credentials through a middleware derived from the framework's
 * `ThrottleRequests` that limits it, as decision record 0050 decides. A limit whose decay is under
 * one second limits nothing: the framework's cache keeps no count for it, so it never throttles.
 * The framework's own public routes are left out. The endpoints that `rules.SEC-005.publicRoutes`
 * lists are not: they are public by design, and a login route is the one that most needs a limit.
 */
final class RateLimits
{
    public const RULE = 'SEC-006';

    /** The framework's rate-limiting middleware, behind the `throttle` alias. */
    public const THROTTLE = 'Illuminate\Routing\Middleware\ThrottleRequests';

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}). An
     * allowlist entry names an endpoint as {@see RouteEntry::endpoints()} does.
     *
     * @template TRoute of object
     *
     * @param  list<RouteEntry<TRoute>>  $routes  The app's route table.
     * @param  callable(TRoute, string): ?int  $namedLimit  The fewest attempts that the rate limiter
     *                                                      of that name allows a request without
     *                                                      credentials to the route, of its limits
     *                                                      whose decay is one second or more:
     *                                                      PHP_INT_MAX when it sets no such limit,
     *                                                      as `Limit::none()` does, and null when
     *                                                      no limiter has the name.
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(
        string $appPath,
        array $routes,
        callable $namedLimit,
        ?string $today = null,
    ): array {
        $manifest = Manifest::find($appPath);
        $authentication = Authentication::middleware($manifest);
        $findings = [];
        foreach ($routes as $route) {
            if (! $route->isApi()
                || $route->isFrameworkPublic()
                || Authentication::authenticated($route, $authentication)) {
                continue;
            }
            $problem = self::problem($route, $namedLimit);
            if ($problem !== null) {
                foreach ($route->endpoints() as $endpoint) {
                    $findings[] = new Finding($endpoint, "{$endpoint} {$problem}");
                }
            }
        }

        return $manifest->allowlist(self::RULE, $today)->problems($findings);
    }

    /**
     * What keeps the route's middleware from limiting a request without credentials, or null when
     * one of them limits it. A throttle middleware that fails every such request is a problem even
     * beside one that limits it.
     *
     * @template TRoute of object
     *
     * @param  RouteEntry<TRoute>  $route
     * @param  callable(TRoute, string): ?int  $namedLimit
     */
    private static function problem(RouteEntry $route, callable $namedLimit): ?string
    {
        $attempts = [];
        foreach ($route->middleware() as ['class' => $class, 'parameters' => $parameters]) {
            if (! is_a($class, self::THROTTLE, true)) {
                continue;
            }
            $limit = self::attempts($route->route, $parameters, $namedLimit);
            if (is_string($limit)) {
                return $limit;
            }
            $attempts[] = $limit;
        }
        if ($attempts === []) {
            return 'has neither authentication nor a rate limit';
        }

        return min($attempts) < PHP_INT_MAX
            ? null
            : 'has no authentication, and its rate limits set no limit, or one whose decay is under one second';
    }

    /**
     * The fewest attempts a throttle middleware with these parameters allows a request without
     * credentials, resolved as `ThrottleRequests::handle()` resolves them, or why it fails such a
     * request. A single parameter names a rate limiter when one has the name. Otherwise the first
     * parameter is the maximum number of attempts, 60 when there is none, and of a `guest|user`
     * pair a request without credentials gets the first; the second is the decay in minutes, 1
     * when there is none. A value that is not a number fails the request, which a single parameter
     * does when it names a limiter that is not defined, and a decay under one second sets no
     * limit.
     *
     * @template TRoute of object
     *
     * @param  TRoute  $route
     * @param  list<string>  $parameters
     * @param  callable(TRoute, string): ?int  $namedLimit
     */
    private static function attempts(object $route, array $parameters, callable $namedLimit): int|string
    {
        if (count($parameters) === 1) {
            try {
                $attempts = $namedLimit($route, $parameters[0]);
            } catch (Throwable $error) {
                return "uses the rate limiter {$parameters[0]}, which fails for a request without "
                    ."credentials: {$error->getMessage()}";
            }
            if ($attempts !== null) {
                return $attempts;
            }
        }
        $maximum = explode('|', $parameters[0] ?? '60', 2)[0];
        if (! is_numeric($maximum)) {
            return count($parameters) === 1
                ? "uses the rate limiter {$parameters[0]}, which is not defined, so every request to it fails"
                : "gives {$maximum} as the maximum attempts of its rate limit, which is not a number, so "
                    .'every request to it fails';
        }
        $decay = $parameters[1] ?? '1';
        if (! is_numeric($decay)) {
            return "gives {$decay} as the decay minutes of its rate limit, which is not a number, so every "
                .'request to it fails';
        }

        // The cache counts in whole seconds, as Repository::getSeconds() truncates the decay.
        return (int) (60 * (float) $decay) < 1 ? PHP_INT_MAX : (int) $maximum;
    }
}
