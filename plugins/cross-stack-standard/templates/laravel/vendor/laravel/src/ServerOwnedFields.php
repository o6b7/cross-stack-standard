<?php

declare(strict_types=1);

namespace CrossStackStandard\Laravel;

use PhpParser\Error;
use PhpParser\Node\Stmt\Class_;
use PhpParser\NodeFinder;
use PhpParser\NodeTraverser;
use PhpParser\NodeVisitor\NameResolver;
use PhpParser\ParserFactory;
use stdClass;
use Throwable;

/**
 * The SEC-014 gate: a model that guards only its key leaves every other attribute mass assignable,
 * so it comes with the rest of the package that decision record 0047 requires, and request input
 * cannot set a column the server owns. The columns the server owns are
 * `rules.SEC-014.serverOwnedFields`, each with the attribute of the authenticated user that
 * supplies it, as in `{"user_id": "id"}`. When a model of the app guards only its key (its
 * fillable list is empty and it guards its key or nothing, or every model is unguarded):
 *
 * - the manifest names at least one server-owned column;
 * - the SEC-013 test, which keeps writes to validated input, is in place;
 * - every write route passes through the strip middleware (`rules.SEC-014.stripMiddleware`), and
 *   a request that sends each server-owned field in its body, its query string or a JSON body
 *   reaches the next middleware without it;
 * - creating the model while a user is authenticated stamps each server-owned column its table has
 *   from that user's attribute.
 *
 * The models are the concrete Eloquent models declared under the PSR-4 directories that the app's
 * `composer.json` autoloads (`app/` when it names none).
 */
final class ServerOwnedFields
{
    public const RULE = 'SEC-014';

    /** The strip middleware the kit ships, which `rules.SEC-014.stripMiddleware` can replace. */
    public const STRIP_MIDDLEWARE = 'App\Http\Middleware\StripServerOwnedFields';

    /** The kit's SEC-013 test, app-relative. */
    public const VALIDATED_INPUT_TEST = 'tests/Feature/CrossStackStandard/ValidatedInputTest.php';

    private const MODEL = 'Illuminate\Database\Eloquent\Model';

    /** A column or an attribute, as `rules.SEC-014.serverOwnedFields` names them. */
    private const NAME = '/^[A-Za-z_][A-Za-z0-9_]*$/D';

    /** A class of `rules.SEC-014.stripMiddleware`, as the manifest schema requires it. */
    private const CLASS_NAME = '/^\\\\?[A-Za-z_][A-Za-z0-9_]*(?:\\\\[A-Za-z_][A-Za-z0-9_]*)*$/D';

    /** The first value the gate gives the authenticated user's attributes, which no real row has. */
    private const SENTINEL = 7_301_001;

    /**
     * The gate's problems for the Laravel app in `$appPath` (see {@see Allowlist::problems()}),
     * then one when the manifest names no server-owned column or the SEC-013 test is missing. An
     * allowlist entry names a write endpoint as {@see RouteEntry::writeEndpoints()} does, or a
     * model class.
     *
     * The test asks the framework through its callbacks: `$guard` gives how a new instance of a
     * model guards its attributes, `$columns` the columns of its table, `$creating` the attributes
     * of a new instance after its creating event, fired while a user with the given attributes is
     * authenticated, and `$strip` the fields of the input that reach the next middleware when the
     * given middleware, with its parameters, handles a request that sends the input in its body,
     * in its query string or as JSON.
     *
     * @template TRoute of object
     *
     * @param  list<RouteEntry<TRoute>>  $routes  The app's route table.
     * @param  callable(class-string): array{fillable: array<mixed>, guarded: array<mixed>, key: string, unguarded: bool}  $guard
     * @param  callable(class-string): array<mixed>  $columns
     * @param  callable(class-string, array<string, int>): array<mixed>  $creating
     * @param  callable(string, list<string>, array<string, int>): array<mixed>  $strip
     * @param  string|null  $today  `YYYY-MM-DD` in UTC; defaults to the current date.
     * @return list<string>
     */
    public static function problems(
        string $appPath,
        array $routes,
        callable $guard,
        callable $columns,
        callable $creating,
        callable $strip,
        ?string $today = null,
    ): array {
        $manifest = Manifest::find($appPath);
        $owned = $manifest->ruleStringMap(self::RULE, 'serverOwnedFields', self::NAME, self::NAME);
        $middleware = ltrim($manifest->ruleString(self::RULE, 'stripMiddleware', self::CLASS_NAME, self::STRIP_MIDDLEWARE), '\\');
        $models = array_values(array_filter(
            self::models($appPath),
            fn (string $class): bool => self::guardsOnlyItsKey($guard($class)),
        ));
        if ($models === []) {
            return $manifest->allowlist(self::RULE, $today)->problems([]);
        }
        $setting = Manifest::PATH.': rules.'.self::RULE;
        if ($owned === []) {
            return ["{$setting}.serverOwnedFields names no column, though ".implode(', ', $models)
                .' guard'.(count($models) === 1 ? 's' : '').' only '.(count($models) === 1 ? 'its' : 'their')
                .' key; name each column the server owns with the attribute of the authenticated user that supplies it,'
                .' as in {"user_id": "id"}'];
        }

        $user = [];
        foreach (array_values($owned) as $index => $attribute) {
            $user[$attribute] = self::SENTINEL + $index;
        }
        $input = array_map(fn (string $attribute): int => $user[$attribute], $owned);
        $findings = [
            ...self::routeFindings($routes, $middleware, $input, $strip),
            ...self::modelFindings($models, $owned, $user, $columns, $creating),
        ];
        $problems = $manifest->allowlist(self::RULE, $today)->problems($findings);
        $test = rtrim($appPath, '/\\').'/'.self::VALIDATED_INPUT_TEST;
        if (! is_file($test) || ! str_contains((string) file_get_contents($test), '[SEC-013]')) {
            $problems[] = $manifest->relativePath($test).' does not hold the SEC-013 test, which keeps the writes of a model'
                .' that guards only its key to validated input; restore it from the kit';
        }

        return $problems;
    }

    /**
     * Whether a model guards only its key: its fillable list is empty and it guards its key or
     * nothing, or every model is unguarded.
     *
     * @param  array{fillable: array<mixed>, guarded: array<mixed>, key: string, unguarded: bool}  $guard
     */
    private static function guardsOnlyItsKey(array $guard): bool
    {
        return $guard['unguarded']
            || ($guard['fillable'] === [] && array_diff(array_filter($guard['guarded'], is_string(...)), [$guard['key']]) === []);
    }

    /**
     * A finding for each write endpoint that does not pass through the strip middleware, or that
     * passes a server-owned field through it.
     *
     * @template TRoute of object
     *
     * @param  list<RouteEntry<TRoute>>  $routes
     * @param  array<string, int>  $input
     * @param  callable(string, list<string>, array<string, int>): array<mixed>  $strip
     * @return list<Finding>
     */
    private static function routeFindings(array $routes, string $middleware, array $input, callable $strip): array
    {
        $fields = implode(', ', array_keys($input));
        $findings = [];
        $reached = [];
        foreach ($routes as $route) {
            $writes = $route->writeEndpoints();
            $entry = $writes === [] ? null : self::stripEntry($route, $middleware);
            if ($entry === null) {
                foreach ($writes as $endpoint) {
                    $findings[] = new Finding($endpoint, "{$endpoint} does not pass through {$middleware}, which strips {$fields} from its input");
                }

                continue;
            }
            $key = $entry['parameters'] === [] ? $entry['class'] : $entry['class'].':'.implode(',', $entry['parameters']);
            $reached[$key] ??= array_values(array_intersect(array_keys($input), array_filter($strip($entry['class'], $entry['parameters'], $input), is_string(...))));
            if ($reached[$key] === []) {
                continue;
            }
            foreach ($writes as $endpoint) {
                $findings[] = new Finding($endpoint, "{$endpoint} passes through {$key}, which lets "
                    .implode(', ', $reached[$key]).' through to the route');
            }
        }

        return $findings;
    }

    /**
     * The route's strip middleware, `$middleware` or a subclass, as its stack lists it.
     *
     * @template TRoute of object
     *
     * @param  RouteEntry<TRoute>  $route
     * @return array{class: string, parameters: list<string>}|null
     */
    private static function stripEntry(RouteEntry $route, string $middleware): ?array
    {
        foreach ($route->middleware() as $entry) {
            if (is_a($entry['class'], $middleware, true)) {
                return $entry;
            }
        }

        return null;
    }

    /**
     * A finding for each model whose creating event does not stamp a server-owned column of its
     * table from the authenticated user, or throws.
     *
     * @param  list<class-string>  $models
     * @param  array<string, string>  $owned
     * @param  array<string, int>  $user
     * @param  callable(class-string): array<mixed>  $columns
     * @param  callable(class-string, array<string, int>): array<mixed>  $creating
     * @return list<Finding>
     */
    private static function modelFindings(array $models, array $owned, array $user, callable $columns, callable $creating): array
    {
        $findings = [];
        foreach ($models as $model) {
            $stamped = array_intersect_key($owned, array_flip(array_filter($columns($model), is_string(...))));
            if ($stamped === []) {
                continue;
            }
            try {
                $attributes = $creating($model, $user);
            } catch (Throwable $error) {
                $findings[] = new Finding($model, "{$model} guards only its key, and creating it threw ".$error::class
                    .": {$error->getMessage()}");

                continue;
            }
            $missing = [];
            foreach ($stamped as $column => $attribute) {
                $value = $attributes[$column] ?? null;
                if (! is_scalar($value) || (string) $value !== (string) $user[$attribute]) {
                    $missing[] = "{$column} from the user's {$attribute}";
                }
            }
            if ($missing !== []) {
                $findings[] = new Finding($model, "{$model} guards only its key, and creating it while a user is"
                    .' authenticated does not stamp '.implode(', ', $missing));
            }
        }

        return $findings;
    }

    /**
     * The concrete Eloquent models declared under the PSR-4 directories that the app's
     * `composer.json` autoloads, in class order. A class whose file does not parse or that does not
     * load is left out.
     *
     * @return list<class-string>
     */
    private static function models(string $appPath): array
    {
        $parser = (new ParserFactory)->createForHostVersion();
        $models = [];
        foreach (self::autoloadedDirs($appPath) as $dir) {
            foreach (PhpFiles::under($appPath, $dir) as $file) {
                $code = (string) file_get_contents($file);
                // A model extends a class, so a file without the keyword is not parsed.
                if (preg_match('/\bextends\b/i', $code) !== 1) {
                    continue;
                }
                try {
                    $statements = (new NodeTraverser(new NameResolver))->traverse($parser->parse($code) ?? []);
                } catch (Error) {
                    continue;
                }
                foreach ((new NodeFinder)->findInstanceOf($statements, Class_::class) as $class) {
                    $name = $class->namespacedName?->toString();
                    if ($name !== null && ! $class->isAbstract() && self::isModel($name)) {
                        $models[$name] = true;
                    }
                }
            }
        }
        $models = array_keys($models);
        sort($models);

        return $models;
    }

    /** @phpstan-assert-if-true class-string $class */
    private static function isModel(string $class): bool
    {
        try {
            return class_exists($class) && is_subclass_of($class, self::MODEL);
        } catch (Throwable) {
            return false;
        }
    }

    /**
     * The app-relative directories of the `autoload.psr-4` map of the app's `composer.json`, or
     * `app` when it has none.
     *
     * @return list<string>
     */
    private static function autoloadedDirs(string $appPath): array
    {
        $file = rtrim($appPath, '/\\').'/composer.json';
        $autoload = is_file($file) ? (JsonFile::readObject($file, 'composer.json')->autoload ?? null) : null;
        $map = $autoload instanceof stdClass ? ($autoload->{'psr-4'} ?? null) : null;
        if (! $map instanceof stdClass) {
            return ['app'];
        }
        $dirs = [];
        foreach (get_object_vars($map) as $paths) {
            foreach (is_array($paths) ? $paths : [$paths] as $path) {
                if (is_string($path)) {
                    $dirs[] = trim($path, '/');
                }
            }
        }

        return array_values(array_unique($dirs));
    }
}
