<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

/**
 * The SEC-002 gate: every GET and HEAD route of the app maps to the index or show action of a
 * controller, as decision record 0042 decides, because browsers, caches, prefetchers and
 * crawlers send these safe methods (RFC 9110) without the user's intent. A web route may also map
 * to create or edit, the form actions that `Route::resource()` registers as GET routes; an API
 * route may not, as `Route::apiResource()` registers neither. A route whose action lives in a
 * Composer package, the framework included, is left out: the app does not name that action. So is
 * the fallback route, which answers the requests no other route matches under whatever name. The
 * gate reads action names only; what a read action does is the reviewer's to check.
 */
final class SafeMethods
{
    public const RULE = 'SEC-002';

    /** The read actions of a resource controller. */
    private const READ_ACTIONS = ['index', 'show'];

    /** The form actions of a web resource controller. */
    private const FORM_ACTIONS = ['create', 'edit'];

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}). An
     * allowlist entry names an endpoint as {@see RouteEntry::endpoints()} does, such as
     * `GET api/v1/email/verify/{id}/{hash}` for a signed link that changes state by design.
     *
     * @param  list<RouteEntry<object>>  $routes  The app's route table.
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(string $appPath, array $routes, ?string $today = null): array
    {
        $manifest = Manifest::find($appPath);
        $findings = [];
        foreach ($routes as $route) {
            $action = $route->action();
            $method = strtolower(explode('@', $action, 2)[1] ?? '');
            $allowed = $route->isApi() ? 'index or show' : 'index, create, show or edit';
            $reads = $route->isApi() ? self::READ_ACTIONS : [...self::READ_ACTIONS, ...self::FORM_ACTIONS];
            if ($route->inPackage() || $route->fallback || in_array($method, $reads, true)) {
                continue;
            }
            foreach ($route->endpoints() as $endpoint) {
                if (str_starts_with($endpoint, 'GET ') || str_starts_with($endpoint, 'HEAD ')) {
                    $target = $action === 'Closure' ? 'a closure' : $action;
                    $findings[] = new Finding($endpoint, "{$endpoint} maps to {$target}, not to {$allowed}");
                }
            }
        }

        return $manifest->allowlist(self::RULE, $today)->problems($findings);
    }
}
