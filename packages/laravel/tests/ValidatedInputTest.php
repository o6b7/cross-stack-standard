<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\RouteEntry;
use CrossStackStandard\Laravel\ValidatedInput;

afterEach(fn () => removeProjects());

/** The requests every app of these tests declares. */
const INPUT_APP = <<<'PHP'
    use Illuminate\Foundation\Http\FormRequest;
    use Illuminate\Http\Request;

    final class UpdateOrderRequest extends FormRequest
    {
        /** A property the request declares, which reads no input. */
        public ?string $note = null;

        /** A static property, which a property fetch on an instance does not read. */
        public static string $shared = '';

        /** A property that only the request reads, so a fetch from outside reads the input. */
        protected array $items = [];
    }

    final class Mailer
    {
        public function input(string $key): string { return $key; }

        public static function all(): array { return []; }
    }

    PHP;

/** A namespace no other test declares. */
function inputNamespace(): string
{
    return 'InputApp'.bin2hex(random_bytes(6));
}

/**
 * The gate's problems for the routes `$routes` makes in an app that declares {@see INPUT_APP} and
 * then `$code` in `$namespace`, in a file of the project, with `$files` beside the manifest.
 *
 * @param  callable(string): list<RouteEntry<TestRoute>>  $routes  The routes, given the namespace.
 * @param  array<string, string>  $files
 * @return list<string>
 */
function inputProblems(string $namespace, string $code, callable $routes, array $files = []): array
{
    $root = project(['.cross-stack/standard.json' => manifest(), ...$files]);
    $file = "{$root}/app/{$namespace}.php";
    mkdir(dirname($file), 0777, true);
    file_put_contents($file, "<?php\n\nnamespace {$namespace};\n\n".INPUT_APP."\n".$code);
    require $file;

    return ValidatedInput::problems($root, $routes($namespace), '2026-11-25');
}

it('passes write actions that read validated input and read actions that read raw input', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function index(Request $request): array { return [$request->input('search')]; }

            public function search(Request $request): array { return $request->all(); }

            public function store(UpdateOrderRequest $request): array { return $request->validated(); }

            public function update(UpdateOrderRequest $request): array
            {
                return [...$request->safe()->only(['reference']), ...$request->validated('note')];
            }

            public function destroy(): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/orders', "{$ns}\\OrderController@index"),
        route(['GET', 'HEAD'], 'api/orders/search', "{$ns}\\OrderController@search"),
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['DELETE'], 'api/orders/{order}', "{$ns}\\OrderController@destroy"),
    ]))->toBe([]);
});

it('reports each write endpoint of an action that reads raw input, with every read', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function update(UpdateOrderRequest $request): array
            {
                return [$request->input('reference'), $request->all(), $request->input('reference')];
            }

            public function destroy(Request $request): array { return [$request->input('reason')]; }
        }
        PHP, fn (string $ns): array => [
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['GET', 'HEAD', 'POST'], 'orders/{order}/edit', "{$ns}\\OrderController@update"),
        route(['DELETE'], 'api/orders/{order}', "{$ns}\\OrderController@destroy"),
    ]))->toBe([
        "PUT api/orders/{order} reads raw request input in {$ns}\\OrderController::update(): \$request->input('reference'), \$request->all(); a write action reads validated() or safe()",
        "PATCH api/orders/{order} reads raw request input in {$ns}\\OrderController::update(): \$request->input('reference'), \$request->all(); a write action reads validated() or safe()",
        "POST orders/{order}/edit reads raw request input in {$ns}\\OrderController::update(): \$request->input('reference'), \$request->all(); a write action reads validated() or safe()",
        "DELETE api/orders/{order} reads raw request input in {$ns}\\OrderController::destroy(): \$request->input('reason'); a write action reads validated() or safe()",
    ]);
});

it('reads each way an action reads raw input', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        use Illuminate\Support\Facades\Request as RequestFacade;

        final class OrderController
        {
            public function __construct(private readonly Request $current) {}

            public function store(Request $request, ?UpdateOrderRequest $optional): array
            {
                $copy = request();

                return [
                    $request->ONLY(['reference']),
                    $request->string('reference'),
                    $optional?->get('reference'),
                    $request->reference,
                    $optional?->note,
                    $optional?->reference,
                    $optional?->shared,
                    $optional?->items,
                    $request->request->get('reference'),
                    $request['reference'],
                    request('reference')->all(),
                    request()->input('reference'),
                    RequestFacade::input('reference'),
                    \Request::all(),
                    $this->current->collect(),
                    $copy->boolean('urgent'),
                    array_map(fn (string $key): mixed => $request->input($key), ['a']),
                ];
            }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ]))->toBe([
        "POST api/orders reads raw request input in {$ns}\\OrderController::store(): \$request->ONLY(['reference']), "
            ."\$request->string('reference'), \$optional?->get('reference'), \$request->reference, \$optional?->reference, \$optional?->shared, \$optional?->items, \$request->request, "
            ."\$request['reference'], request('reference'), request()->input('reference'), RequestFacade::input('reference'), "
            ."\\Request::all(), \$this->current->collect(), \$copy->boolean('urgent'), \$request->input(\$key); "
            .'a write action reads validated() or safe()',
    ]);
});

it('leaves out what is not raw input of the body', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            private Mailer $mailer;

            public function __construct(private readonly Request $current) {}

            public function store(UpdateOrderRequest $request, Mailer $mailer, $untyped): array
            {
                $validated = $request->validate(['reference' => 'required']);
                $other = $mailer;
                $both = $untyped ? request() : $mailer;
                $mixed = request();
                $mixed = $mailer;

                return [
                    $validated,
                    $request->query('page'),
                    $request->query,
                    $request->headers->get('X-Trace'),
                    $request->header('X-Trace'),
                    $request->file('attachment'),
                    $request->user(),
                    $request->route('order'),
                    $request->has('reference'),
                    $request->note,
                    $mailer->input('reference'),
                    $other->input('reference'),
                    $this->mailer->input('reference'),
                    $both->input('reference'),
                    $mixed->input('reference'),
                    $untyped->input('reference'),
                    $mailer->current->input('reference'),
                    Mailer::all(),
                    request(),
                    request(...),
                ];
            }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ]))->toBe([]);
});

it('reads a closure action and names it by its file and line', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        function closures(): array
        {
            return [
                'write' => fn (Request $request): array => $request->all(),
            ];
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/notes', closureOf("{$ns}\\closures", 'write')),
    ]))->toBe([
        "POST api/notes reads raw request input in the closure at app/{$ns}.php:30: \$request->all(); a write action reads validated() or safe()",
    ]);
});

it('leaves out the fallback route and a route whose action does not exist', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function store(Request $request): array { return $request->all(); }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], '{fallbackPlaceholder}', "{$ns}\\OrderController@store", fallback: true),
        route(['POST'], 'api/orders', "{$ns}\\OrderController@missing"),
    ]))->toBe([]);
});

it('does not read a helper method that the action calls', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function store(Request $request): array { return $this->payload($request); }

            private function payload(Request $request): array { return $request->all(); }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ]))->toBe([]);
});

it('excuses the allowlisted endpoints and reports an entry that excuses nothing', function () {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function store(Request $request): array { return $request->all(); }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ], ['.cross-stack/allowlists/SEC-013.json' => allowlistOf('SEC-013', 'POST api/orders', 'POST api/orders/import')]))->toBe([
        '.cross-stack/allowlists/SEC-013.json: the entry for POST api/orders/import excuses nothing; remove it',
    ]);
});

it('reads each input method of the request', function (string $method) {
    $ns = inputNamespace();
    expect(inputProblems($ns, <<<PHP
        final class OrderController
        {
            public function store(Request \$request): mixed { return \$request->{$method}('reference'); }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ]))->toBe([
        "POST api/orders reads raw request input in {$ns}\\OrderController::store(): \$request->{$method}('reference'); a write action reads validated() or safe()",
    ]);
})->with([
    'all', 'input', 'post', 'json', 'get', 'only', 'except', 'collect', 'fluent', 'toArray',
    'offsetGet', 'str', 'string', 'boolean', 'integer', 'float', 'clamp', 'date', 'interval',
    'uuid', 'ulid', 'enum', 'enums', 'array', 'whenHas', 'whenFilled', 'whenEnum',
]);
