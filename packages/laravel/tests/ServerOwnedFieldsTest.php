<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\ServerOwnedFields;
use Illuminate\Database\Eloquent\Model;
use PHPUnit\Framework\Assert;

afterEach(fn () => removeProjects());

/**
 * The stand-in for a model of these tests: what the framework would say about a model, which each
 * model of a test's app overrides. By default it guards only its key, its table has `user_id`,
 * and its creating hook stamps `user_id` from the user's `id`, as the kit's hook does.
 */
abstract class OwnedModel extends Model
{
    /** @return list<string> */
    public static function fillableList(): array
    {
        return [];
    }

    /** @return list<string> */
    public static function guardedList(): array
    {
        return ['id'];
    }

    /** @return list<string> */
    public static function columnList(): array
    {
        return ['id', 'user_id', 'title'];
    }

    /**
     * The attributes of a new instance after its creating event, while a user with `$user` is
     * authenticated.
     *
     * @param  array<string, int>  $user
     * @return array<mixed>
     */
    public static function created(array $user): array
    {
        return ['user_id' => $user['id'] ?? null];
    }
}

/** The stand-in for a strip middleware: it removes the fields its parameters name. */
class StripFields
{
    /**
     * The fields of `$input` that reach the next middleware.
     *
     * @param  list<string>  $parameters
     * @param  array<string, int>  $input
     * @return list<string>
     */
    public static function reached(array $parameters, array $input): array
    {
        return array_keys(array_diff_key($input, array_flip($parameters)));
    }
}

/** @return class-string<OwnedModel> */
function ownedModel(string $class): string
{
    return is_subclass_of($class, OwnedModel::class) ? $class : throw new LogicException("{$class} is not a test model");
}

/** A namespace no other test declares. */
function ownedNamespace(): string
{
    return 'OwnedApp'.bin2hex(random_bytes(6));
}

/** The kit's SEC-013 test, as far as the gate reads it. */
const SEC_013_TEST = ['tests/Feature/CrossStackStandard/ValidatedInputTest.php' => "<?php\n\ntest('[SEC-013] write routes read only validated input', fn () => null);\n"];

/**
 * The gate's problems for the routes `$routes` makes in an app that declares `$code` in
 * `$namespace`, in `app/`, with the SEC-014 options `$settings` and `$files` beside the manifest.
 *
 * @param  callable(string): list<RouteEntry<TestRoute>>  $routes  The routes, given the namespace.
 * @param  array<mixed>|stdClass  $settings
 * @param  array<string, string>  $files
 * @return list<string>
 */
function ownedProblems(
    string $namespace,
    string $code,
    callable $routes,
    array|stdClass $settings = ['serverOwnedFields' => ['user_id' => 'id']],
    array $files = SEC_013_TEST,
    bool $unguarded = false,
): array {
    $settings = is_array($settings) ? ['stripMiddleware' => "{$namespace}\\StripServerOwnedFields", ...$settings] : $settings;
    $root = project(['.cross-stack/standard.json' => manifest(['rules' => ['SEC-014' => $settings]]), ...$files]);
    $file = "{$root}/app/{$namespace}.php";
    mkdir(dirname($file), 0777, true);
    file_put_contents($file, "<?php\n\nnamespace {$namespace};\n\nclass StripServerOwnedFields extends \\StripFields {}\n\n{$code}");
    require $file;

    return ServerOwnedFields::problems(
        $root,
        $routes($namespace),
        fn (string $class): array => [
            'fillable' => ownedModel($class)::fillableList(),
            'guarded' => ownedModel($class)::guardedList(),
            'key' => 'id',
            'unguarded' => $unguarded,
        ],
        fn (string $class): array => ownedModel($class)::columnList(),
        fn (string $class, array $user): array => ownedModel($class)::created($user),
        fn (string $class, array $parameters, array $input): array => is_subclass_of($class, StripFields::class)
            ? $class::reached($parameters, $input)
            : throw new LogicException("{$class} is not a test middleware"),
        '2026-11-25',
    );
}

/**
 * The write routes of an order API, each through the middleware `$stack`.
 *
 * @param  list<string>  $stack
 * @return list<RouteEntry<TestRoute>>
 */
function orderRoutes(string $ns, array $stack): array
{
    return [
        route(['GET', 'HEAD'], 'api/orders', "{$ns}\\OrderController@index"),
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store", $stack),
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update", $stack),
    ];
}

it('passes an app whose models list their fillable attributes or guard more than their key', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function fillableList(): array { return ['title']; }
        }

        final class Invoice extends \OwnedModel
        {
            public static function guardedList(): array { return ['*']; }
        }

        final class Payment extends \OwnedModel
        {
            public static function guardedList(): array { return ['id', 'user_id']; }

            public static function created(array $user): array { return []; }
        }
        PHP, fn (string $ns): array => orderRoutes($ns, []), new stdClass, []))->toBe([]);
});

it('passes a model that guards only its key with the whole package', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}

        final class Tag extends \OwnedModel
        {
            public static function columnList(): array { return ['id', 'name']; }

            public static function created(array $user): array { return []; }
        }

        final class OrderController {}
        PHP, fn (string $ns): array => [
        ...orderRoutes($ns, ['Illuminate\Routing\Middleware\SubstituteBindings', "{$ns}\\StripServerOwnedFields:user_id"]),
        route(['POST'], '{fallbackPlaceholder}', fn () => 404, fallback: true),
        route(['POST'], 'api/assert', Assert::class.'@assertTrue'),
    ]))->toBe([]);
});

it('requires a server-owned column when a model guards only its key', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}
        PHP, fn (string $ns): array => orderRoutes($ns, []), ['serverOwnedFields' => new stdClass], []))->toBe([
        ".cross-stack/standard.json: rules.SEC-014.serverOwnedFields names no column, though {$ns}\\Order guards only its key; name each column the server owns with the attribute of the authenticated user that supplies it, as in {\"user_id\": \"id\"}",
    ])->and(ownedProblems($ns2 = ownedNamespace(), <<<'PHP'
        final class Order extends \OwnedModel {}

        final class Invoice extends \OwnedModel {}
        PHP, fn (string $ns): array => [], new stdClass))->toBe([
        ".cross-stack/standard.json: rules.SEC-014.serverOwnedFields names no column, though {$ns2}\\Invoice, {$ns2}\\Order guard only their key; name each column the server owns with the attribute of the authenticated user that supplies it, as in {\"user_id\": \"id\"}",
    ]);
});

it('reads only the server-owned fields among the keys that reach the route', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}

        final class StripAndMerge extends StripServerOwnedFields
        {
            public static function reached(array $parameters, array $input): array
            {
                return [...parent::reached($parameters, $input), 'locale', 'body'];
            }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store", ["{$ns}\\StripAndMerge:user_id"]),
    ]))->toBe([]);
});

it('reports each write endpoint that does not strip the server-owned fields', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store", ['Illuminate\Routing\Middleware\SubstituteBindings']),
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update", ["{$ns}\\StripServerOwnedFields:tenant_id"]),
        route(['DELETE'], 'api/orders/{order}', "{$ns}\\OrderController@destroy", ["{$ns}\\StripServerOwnedFields"]),
        route(['GET', 'HEAD', 'POST'], 'orders/{order}/edit', "{$ns}\\OrderController@edit", ["{$ns}\\StripServerOwnedFields:tenant_id"]),
    ], ['serverOwnedFields' => ['user_id' => 'id', 'tenant_id' => 'tenant_id']]))->toBe([
        "POST api/orders does not pass through {$ns}\\StripServerOwnedFields, which strips user_id, tenant_id from its input",
        "PUT api/orders/{order} passes through {$ns}\\StripServerOwnedFields:tenant_id, which lets user_id through to the route",
        "PATCH api/orders/{order} passes through {$ns}\\StripServerOwnedFields:tenant_id, which lets user_id through to the route",
        "DELETE api/orders/{order} passes through {$ns}\\StripServerOwnedFields, which lets user_id, tenant_id through to the route",
        "POST orders/{order}/edit passes through {$ns}\\StripServerOwnedFields:tenant_id, which lets user_id through to the route",
    ]);
});

it('takes a subclass of the strip middleware and the middleware the manifest names', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}

        final class StripOwnerFields extends StripServerOwnedFields {}

        final class StripEverything extends \StripFields
        {
            public static function reached(array $parameters, array $input): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store", ["\\{$ns}\\StripOwnerFields:user_id"]),
    ]))->toBe([])
        ->and(ownedProblems($ns2 = ownedNamespace(), <<<'PHP'
        final class Order extends \OwnedModel {}

        final class StripEverything extends \StripFields
        {
            public static function reached(array $parameters, array $input): array { return []; }
        }
        PHP, fn (string $ns): array => [
            route(['POST'], 'api/orders', "{$ns}\\OrderController@store", ["{$ns}\\StripEverything"]),
            route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update", ["{$ns}\\StripServerOwnedFields:user_id"]),
        ], ['stripMiddleware' => "\\{$ns2}\\StripEverything", 'serverOwnedFields' => ['user_id' => 'id']]))->toBe([
            "PUT api/orders/{order} does not pass through {$ns2}\\StripEverything, which strips user_id from its input",
        ]);
});

it('reports a model whose creating hook does not stamp a server-owned column its table has', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function columnList(): array { return ['id', 'user_id', 'tenant_id']; }

            public static function created(array $user): array { return ['tenant_id' => (string) $user['tenant_id']]; }
        }

        final class Invoice extends \OwnedModel
        {
            public static function created(array $user): array { return ['user_id' => $user['id'] + 1]; }
        }

        final class Payment extends \OwnedModel
        {
            public static function created(array $user): array { return ['user_id' => [$user['id']]]; }
        }

        final class Refund extends \OwnedModel
        {
            public static function created(array $user): array { throw new \RuntimeException('no such table: refunds'); }
        }

        final class Tag extends \OwnedModel
        {
            public static function columnList(): array { return ['id', 'name']; }

            public static function created(array $user): array { throw new \LogicException('not fired'); }
        }
        PHP, fn (string $ns): array => [], ['serverOwnedFields' => ['user_id' => 'id', 'tenant_id' => 'tenant_id']]))->toBe([
        "{$ns}\\Invoice guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
        "{$ns}\\Order guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
        "{$ns}\\Payment guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
        "{$ns}\\Refund guards only its key, and creating it threw RuntimeException: no such table: refunds",
    ]);
});

it('gives each attribute of the user its own value', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function columnList(): array { return ['id', 'user_id', 'owner_id', 'tenant_id']; }

            public static function created(array $user): array
            {
                return ['user_id' => $user['id'], 'owner_id' => $user['id'], 'tenant_id' => $user['id']];
            }
        }
        PHP, fn (string $ns): array => [], ['serverOwnedFields' => ['user_id' => 'id', 'owner_id' => 'id', 'tenant_id' => 'tenant_id']]))->toBe([
        "{$ns}\\Order guards only its key, and creating it while a user is authenticated does not stamp tenant_id from the user's tenant_id",
    ]);
});

it('reads which models guard only their key', function (array $fillable, array $guarded, bool $unguarded, bool $keyOnly) {
    $ns = ownedNamespace();
    $code = sprintf(<<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function fillableList(): array { return %s; }

            public static function guardedList(): array { return %s; }

            public static function created(array $user): array { return []; }
        }
        PHP, var_export($fillable, true), var_export($guarded, true));

    expect(ownedProblems($ns, $code, fn (string $ns): array => [], unguarded: $unguarded))->toBe($keyOnly ? [
        "{$ns}\\Order guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
    ] : []);
})->with([
    'its key' => [[], ['id'], false, true],
    'nothing' => [[], [], false, true],
    'everything' => [[], ['*'], false, false],
    'its key and a column' => [[], ['id', 'user_id'], false, false],
    'a column, not its key' => [[], ['user_id'], false, false],
    'a fillable list' => [['title'], ['*'], false, false],
    'a fillable list on an unguarded app' => [['title'], ['*'], true, true],
]);

it('finds the models under the directories composer.json autoloads', function () {
    $ns = ownedNamespace();
    $models = <<<PHP
        <?php

        namespace {$ns}\\Modules;

        final class Shipment extends \\OwnedModel
        {
            public static function created(array \$user): array { return []; }
        }

        abstract class Base extends \\OwnedModel
        {
            public static function created(array \$user): array { return []; }
        }

        final class Helper extends \\StripFields {}

        \$anonymous = new class extends \\OwnedModel {};
        PHP;
    $root = project([
        '.cross-stack/standard.json' => manifest(['rules' => ['SEC-014' => ['serverOwnedFields' => ['user_id' => 'id']]]]),
        'composer.json' => json(['autoload' => ['psr-4' => ['App\\' => 'app/', "{$ns}\\Modules\\" => ['modules/', 'more/']]]]),
        'modules/Shipment.php' => $models,
        'more/Broken.php' => "<?php\n\nnamespace {$ns};\n\nfinal class Broken extends \\OwnedModel {",
        'more/Unloaded.php' => "<?php\n\nnamespace {$ns};\n\nfinal class Unloaded extends \\OwnedModel {}\n",
        'lib/Parcel.php' => "<?php\n\nnamespace {$ns};\n\nfinal class Parcel extends \\OwnedModel {}\n",
        'app/Plain.php' => "<?php\n\nfunction plain(): void {}\n",
        ...SEC_013_TEST,
    ]);
    require "{$root}/modules/Shipment.php";
    require "{$root}/lib/Parcel.php";

    expect(ServerOwnedFields::problems(
        $root,
        [],
        fn (string $class): array => ['fillable' => [], 'guarded' => ['id'], 'key' => 'id', 'unguarded' => false],
        fn (string $class): array => ['user_id'],
        fn (string $class, array $user): array => ownedModel($class)::created($user),
        fn (string $class, array $parameters, array $input): array => [],
        '2026-11-25',
    ))->toBe([
        "{$ns}\\Modules\\Shipment guards only its key, and creating it while a user is authenticated does not stamp user_id from the user's id",
    ]);
});

it('looks in app/ when composer.json maps no PSR-4 directory', function (mixed $composer) {
    $ns = ownedNamespace();
    $root = project([
        '.cross-stack/standard.json' => manifest(['rules' => ['SEC-014' => ['serverOwnedFields' => new stdClass]]]),
        'composer.json' => json($composer),
        'app/Order.php' => "<?php\n\nnamespace {$ns};\n\nfinal class Order extends \\OwnedModel {}\n",
    ]);
    require "{$root}/app/Order.php";

    expect(ServerOwnedFields::problems(
        $root,
        [],
        fn (string $class): array => ['fillable' => [], 'guarded' => ['id'], 'key' => 'id', 'unguarded' => false],
        fn (string $class): array => [],
        fn (string $class, array $user): array => [],
        fn (string $class, array $parameters, array $input): array => [],
        '2026-11-25',
    ))->toHaveCount(1);
})->with([
    'no autoload' => [['name' => 'acme/app']],
    'an autoload list' => [['autoload' => []]],
    'a classmap only' => [['autoload' => ['classmap' => ['database/seeders']]]],
]);

it('requires the SEC-013 test when a model guards only its key', function (?string $test) {
    $ns = ownedNamespace();
    $files = $test === null ? [] : ['tests/Feature/CrossStackStandard/ValidatedInputTest.php' => $test];
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel {}
        PHP, fn (string $ns): array => [], files: $files))->toBe([
        'tests/Feature/CrossStackStandard/ValidatedInputTest.php does not hold the SEC-013 test, which keeps the writes of a model that guards only its key to validated input; restore it from the kit',
    ]);
})->with([
    'missing' => [null],
    'emptied' => ["<?php\n"],
]);

it('excuses the allowlisted endpoints and models and reports an entry that excuses nothing', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function created(array $user): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ], files: [
        ...SEC_013_TEST,
        '.cross-stack/allowlists/SEC-014.json' => allowlistOf('SEC-014', 'POST api/orders', "{$ns}\\Order", 'POST api/orders/import'),
    ]))->toBe([
        '.cross-stack/allowlists/SEC-014.json: the entry for POST api/orders/import excuses nothing; remove it',
    ]);
});

it('reports a stale entry when no model guards only its key', function () {
    $ns = ownedNamespace();
    expect(ownedProblems($ns, <<<'PHP'
        final class Order extends \OwnedModel
        {
            public static function fillableList(): array { return ['title']; }
        }
        PHP, fn (string $ns): array => [], files: [
        '.cross-stack/allowlists/SEC-014.json' => allowlistOf('SEC-014', "{$ns}\\Order"),
    ]))->toBe([
        ".cross-stack/allowlists/SEC-014.json: the entry for {$ns}\\Order excuses nothing; remove it",
    ]);
});

it('fails on a setting the schema or the gate refuses', function (array $settings, string $message) {
    expect(fn () => ownedProblems(ownedNamespace(), 'final class Order extends \OwnedModel {}', fn (string $ns): array => [], $settings))
        ->toThrow(ConfigurationError::class, $message);
})->with([
    'a column that is not a name' => [['serverOwnedFields' => ['user id' => 'id']], 'rules.SEC-014.serverOwnedFields names user id, which does not match'],
    'an attribute that is not a name' => [['serverOwnedFields' => ['user_id' => 'user.id']], 'rules.SEC-014.serverOwnedFields.user_id must be a string that matches'],
    'a list of columns' => [['serverOwnedFields' => ['user_id']], 'rules.SEC-014.serverOwnedFields must be an object'],
    'a middleware that is not a class' => [['stripMiddleware' => 'strip-owned'], 'rules.SEC-014.stripMiddleware must be a string that matches'],
]);
