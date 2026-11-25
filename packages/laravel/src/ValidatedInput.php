<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

/**
 * The SEC-013 gate: every write route, one that takes POST, PUT, PATCH or DELETE, persists only
 * validated input, as decision records 0044 and 0047 decide, so its action reads input with the
 * form request's `validated()` or `safe()` and reads no raw request input, as
 * {@see RawInputReader} reads it. The gate reads the routes the app registers, so a controller
 * method that no write route reaches, such as a read action whose name is not index or show, is
 * not read. A route whose action a Composer package defines is left out, and so is the fallback
 * route. The gate reads the action and the closures inside it; a helper method or a service that
 * the action calls is not read.
 */
final class ValidatedInput
{
    public const RULE = 'SEC-013';

    /** The methods of a write route. */
    private const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}). An
     * allowlist entry names an endpoint as {@see RouteEntry::endpoints()} does.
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
            $writes = array_filter(
                $route->endpoints(),
                fn (string $endpoint): bool => in_array(explode(' ', $endpoint, 2)[0], self::WRITE_METHODS, true),
            );
            $function = $writes === [] || $route->inPackage() || $route->fallback ? null : $route->actionFunction();
            $reads = $function === null ? [] : RawInputReader::read($function);
            if ($function === null || $reads === []) {
                continue;
            }
            $site = PhpFunction::site($manifest, $function);
            foreach ($writes as $endpoint) {
                $findings[] = new Finding($endpoint, "{$endpoint} reads raw request input in {$site}: "
                    .implode(', ', $reads).'; a write action reads validated() or safe()');
            }
        }

        return $manifest->allowlist(self::RULE, $today)->problems($findings);
    }
}
