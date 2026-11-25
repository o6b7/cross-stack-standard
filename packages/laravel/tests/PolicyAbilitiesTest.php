<?php

declare(strict_types=1);

use CrossStackStandard\Laravel\ConfigurationError;
use CrossStackStandard\Laravel\PolicyAbilities;
use CrossStackStandard\Laravel\RouteEntry;
use Illuminate\Routing\RouteBinding;

afterEach(fn () => removeProjects());

const AUTHORIZE = 'Illuminate\Auth\Middleware\Authorize';

/**
 * The models, policies and enum every app of these tests declares: Order and User have policies,
 * Invoice has none, Report is no model and Model is the app's abstract base model.
 */
const POLICY_APP = <<<'PHP'
    use Illuminate\Contracts\Auth\Access\Gate as GateContract;
    use Illuminate\Contracts\Auth\Authenticatable;
    use Illuminate\Database\Eloquent\Model as Eloquent;
    use Illuminate\Foundation\Http\FormRequest;
    use Illuminate\Http\Request;
    use Illuminate\Support\Facades\Auth;
    use Illuminate\Support\Facades\Gate;

    abstract class Model extends Eloquent {}

    final class Order extends Model {}

    final class OrderItem extends Model {}

    final class Invoice extends Model {}

    final class User extends Model {}

    final class Report {}

    final class OrderPolicy
    {
        public function viewAny(): bool { return true; }

        public function view(): bool { return true; }

        public function create(): bool { return true; }

        public function update(): bool { return true; }
    }

    final class OrderItemPolicy
    {
        public function update(): bool { return true; }
    }

    final class UserPolicy
    {
        public function view(): bool { return true; }
    }

    enum Ability: string
    {
        case Update = 'update';
        case Archive = 'archive';
    }

    enum Plain
    {
        case update;
    }

    PHP;

/** A namespace no other test declares. */
function policyNamespace(): string
{
    return 'PolicyApp'.bin2hex(random_bytes(6));
}

/**
 * Declares the app's classes, {@see POLICY_APP} and then `$code`, in namespace `$namespace` of a
 * file in `$root`, as an app's source files hold them, and loads them.
 */
function declareApp(string $root, string $namespace, string $code): void
{
    $file = "{$root}/app/{$namespace}.php";
    if (! is_dir(dirname($file))) {
        mkdir(dirname($file), 0777, true);
    }
    file_put_contents($file, "<?php\n\nnamespace {$namespace};\n\n".POLICY_APP."\n".$code);
    require $file;
}

/**
 * The gate's problems for the routes `$routes` makes in an app that declares `$code` in
 * `$namespace`, with `$files` beside the manifest; the user model is the app's User, and a class
 * `X` has a policy when the app declares `XPolicy`.
 *
 * @param  callable(string): list<RouteEntry<TestRoute>>  $routes  The routes, given the namespace.
 * @param  array<string, string>  $files
 * @param  (callable(string): ?string)|null  $bindingFor
 * @return list<string>
 */
function policyProblems(
    string $namespace,
    string $code,
    callable $routes,
    array $files = [],
    ?string $userModel = 'User',
    ?callable $bindingFor = null,
): array {
    $root = project(['.cross-stack/standard.json' => manifest(), ...$files]);
    declareApp($root, $namespace, $code);

    return PolicyAbilities::problems(
        $root,
        $routes($namespace),
        fn (string $class): ?object => class_exists("{$class}Policy") ? new ("{$class}Policy") : null,
        $userModel === null ? null : "{$namespace}\\{$userModel}",
        $bindingFor,
        '2026-11-25',
    );
}

/** The closure `$key` among those the app's function `$function` returns. */
function closureOf(string $function, string $key): Closure
{
    $closures = is_callable($function) ? $function() : null;
    $closure = is_array($closures) ? ($closures[$key] ?? null) : null;
    if (! $closure instanceof Closure) {
        throw new LogicException("{$function}() returns no closure {$key}");
    }

    return $closure;
}

it('passes routes whose can middleware names an ability the policy of its model defines', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function index(): array { return []; }

            public function update(Order $order): array { return []; }

            public function store(): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/orders', "{$ns}\\OrderController@index", [AUTHORIZE.":viewAny,{$ns}\\Order"]),
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update", [AUTHORIZE.':update,order']),
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store", [AUTHORIZE.":create,\\{$ns}\\Order"]),
    ]))->toBe([]);
});

it('reports each endpoint of an API route that checks no ability', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function update(Order $order): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['PUT', 'PATCH'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['GET', 'HEAD'], 'api/ping', fn (): string => 'pong'),
    ]))->toBe([
        "PUT api/orders/{order} checks no policy ability: none in its middleware, in {$ns}\\OrderController@update or in the authorize() of a form request it takes",
        "PATCH api/orders/{order} checks no policy ability: none in its middleware, in {$ns}\\OrderController@update or in the authorize() of a form request it takes",
        'GET api/ping checks no policy ability: none in its middleware, in its closure or in the authorize() of a form request it takes',
    ]);
});

it('reads the Gate calls of an action, with the model a typed parameter or a class names', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function index(): array
            {
                Gate::authorize('viewAny', Order::class);

                return [];
            }

            public function show(Order $order): array
            {
                abort_unless(Gate::allows('view', $order), 403);

                return [];
            }

            public function update(?Order $order): array
            {
                if (Gate::denies('update', $order)) {
                    abort(403);
                }

                return [];
            }

            public function store(): array
            {
                return Gate::inspect('create', [Order::class, 'draft'])->allowed() ? [] : [];
            }
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/orders', "{$ns}\\OrderController@index"),
        route(['GET', 'HEAD'], 'api/orders/{order}', "{$ns}\\OrderController@show"),
        route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
    ]))->toBe([]);
});

it('reports an ability the policy lacks, a model without a policy and a class that is no model', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function destroy(Order $order): array
            {
                Gate::authorize('delete', $order);
                abort_unless(Gate::allows('delete', $order), 403);

                return [];
            }

            public function invoice(Invoice $invoice): array
            {
                Gate::authorize('view', $invoice);

                return [];
            }

            public function report(): array
            {
                Gate::authorize('view', Report::class);

                return [];
            }
        }
        PHP, fn (string $ns): array => [
        route(['DELETE'], 'api/orders/{order}', "{$ns}\\OrderController@destroy"),
        route(['GET', 'HEAD'], 'api/invoices/{invoice}', "{$ns}\\OrderController@invoice"),
        route(['GET', 'HEAD'], 'api/report', "{$ns}\\OrderController@report", [AUTHORIZE.':view,invoice']),
    ]))->toBe([
        "DELETE api/orders/{order} checks delete on {$ns}\\Order in {$ns}\\OrderController::destroy(), but {$ns}\\OrderPolicy has no delete() method",
        "GET api/invoices/{invoice} checks view on {$ns}\\Invoice in {$ns}\\OrderController::invoice(), which has no policy",
        'GET api/report checks view on the route parameter invoice in its can middleware, which the route does not have',
        "GET api/report checks view on {$ns}\\Report in {$ns}\\OrderController::report(), which has no policy",
    ]);
});

it('reads the authorize() of a form request, where a property or route() names a route parameter', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class UpdateOrder extends FormRequest
        {
            public function authorize(): bool
            {
                return $this->user()->can('update', $this->order);
            }
        }

        final class UpdateItem extends FormRequest
        {
            public function authorize(): bool
            {
                return $this->user()?->can('update', $this->route('order_item')) ?? false;
            }
        }

        final class ArchiveOrder extends FormRequest
        {
            public function authorize(): bool
            {
                return $this->user()->can('archive', $this->order);
            }
        }

        final class OrderController
        {
            public function update(UpdateOrder $request, Order $order): array { return []; }

            public function item(UpdateItem $request, OrderItem $orderItem): array { return []; }

            public function archive(ArchiveOrder $request, int $order): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['PUT'], 'api/items/{order_item}', "{$ns}\\OrderController@item"),
        route(['POST'], 'api/orders/{order}/archive', "{$ns}\\OrderController@archive"),
    ]))->toBe([
        "POST api/orders/{order}/archive checks archive on the route parameter order in {$ns}\\ArchiveOrder::authorize(), which its action does not bind to a model",
    ]);
});

it('reports an ability named at runtime and one with no model, and passes a model the source does not state', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function update(Order $order, string $ability): array
            {
                Gate::authorize($ability, $order);

                return [];
            }

            public function export(): array
            {
                Gate::authorize('export-orders');

                return [];
            }

            public function items(Order $order): array
            {
                Gate::authorize('update', $order->items);

                return [];
            }
        }
        PHP, fn (string $ns): array => [
        route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['GET', 'HEAD'], 'api/orders/export', "{$ns}\\OrderController@export"),
        route(['GET', 'HEAD'], 'api/orders/{order}/items', "{$ns}\\OrderController@items"),
        route(['GET', 'HEAD'], 'api/reports', "{$ns}\\OrderController@export", [AUTHORIZE.':view-reports']),
    ]))->toBe([
        "PUT api/orders/{order} checks an ability named at runtime, \$ability, in {$ns}\\OrderController::update()",
        "GET api/orders/export checks export-orders with no model in {$ns}\\OrderController::export(), so no policy decides it",
        'GET api/reports checks view-reports with no model in its can middleware, so no policy decides it',
        "GET api/reports checks export-orders with no model in {$ns}\\OrderController::export(), so no policy decides it",
    ]);
});

it('resolves the authenticated user to the user model, and reports it when the app configures none', function () {
    $ns = policyNamespace();
    $code = <<<'PHP'
        final class ProfileController
        {
            public function show(Request $request): array
            {
                Gate::authorize('view', $request->user());

                return [];
            }

            public function edit(): array
            {
                abort_unless(auth()->user()->can('view', Auth::user()), 403);

                return [];
            }

            public function guard(): array
            {
                Gate::authorize('view', Auth::guard('api')->user());

                return [];
            }
        }
        PHP;
    $routes = fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/user', "{$ns}\\ProfileController@show"),
        route(['GET', 'HEAD'], 'api/user/edit', "{$ns}\\ProfileController@edit"),
        route(['GET', 'HEAD'], 'api/user/guard', "{$ns}\\ProfileController@guard"),
    ];
    expect(policyProblems($ns, $code, $routes))->toBe([]);
    $other = policyNamespace();
    expect(policyProblems($other, $code, $routes, userModel: null))->toBe([
        "GET api/user checks view on the authenticated user in {$other}\\ProfileController::show(), but the app configures no user model",
        "GET api/user/edit checks view on the authenticated user in {$other}\\ProfileController::edit(), but the app configures no user model",
        "GET api/user/guard checks view on the authenticated user in {$other}\\ProfileController::guard(), but the app configures no user model",
    ]);
});

it('reads the other ways to check an ability, and an ability in kebab case or as an enum case', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function forUser(Request $request, Order $order): array
            {
                Gate::forUser($request->user())->authorize('update', $order);

                return [];
            }

            public function contract(GateContract $gate, Order $order): array
            {
                $gate->authorize('view', $order);

                return [];
            }

            public function trait(Order $order): array
            {
                $this->authorize('view-any', $order);
                $this->authorizeForUser(Auth::user(), 'update', $order);

                return [];
            }

            public function any(Order $order): array
            {
                abort_unless(Gate::any(['view', 'update'], $order) && request()->user()->canAny(['view'], $order), 403);

                return [];
            }

            public function enum(Order $order): array
            {
                Gate::authorize(Ability::Update, $order);
                Gate::authorize(Plain::update, $order);

                return [];
            }

            public function archive(Order $order): array
            {
                Gate::authorize(Ability::Archive, $order);

                return [];
            }

            public function assigned(): array
            {
                $order = new Order;
                $draft = Order::class;
                Gate::authorize('create', $order);
                Gate::authorize('create', $draft);

                return [];
            }

            private function authorize(string $ability, mixed $model): void {}

            private function authorizeForUser(mixed $user, string $ability, mixed $model): void {}
        }
        PHP, fn (string $ns): array => [
        route(['PUT'], 'api/orders/{order}/for-user', "{$ns}\\OrderController@forUser"),
        route(['PUT'], 'api/orders/{order}/contract', "{$ns}\\OrderController@contract"),
        route(['PUT'], 'api/orders/{order}/trait', "{$ns}\\OrderController@trait"),
        route(['PUT'], 'api/orders/{order}/any', "{$ns}\\OrderController@any"),
        route(['PUT'], 'api/orders/{order}/enum', "{$ns}\\OrderController@enum"),
        route(['PUT'], 'api/orders/{order}/archive', "{$ns}\\OrderController@archive"),
        route(['POST'], 'api/orders/assigned', "{$ns}\\OrderController@assigned"),
    ]))->toBe([
        "PUT api/orders/{order}/archive checks archive on {$ns}\\Order in {$ns}\\OrderController::archive(), but {$ns}\\OrderPolicy has no archive() method",
    ]);
});

it('passes a variable assigned twice, and reports a list of abilities unpacked at runtime', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            /** @param  list<string>  $abilities */
            public function update(Order $order, array $abilities): array
            {
                $model = new Invoice;
                $model = $order;
                Gate::authorize('update', $model);
                Gate::any([...$abilities], $order);

                return [];
            }

            /** @param  list<mixed>  $arguments */
            public function spread(array $arguments): array
            {
                Gate::authorize(...$arguments);

                return [];
            }

            public function edit(Invoice $invoice): array
            {
                $invoice = $invoice->fresh();
                $invoice = $invoice->replicate();
                Gate::authorize('view', $invoice);

                return [];
            }
        }
        PHP, fn (string $ns): array => [
        route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['POST'], 'api/orders/spread', "{$ns}\\OrderController@spread"),
        route(['PUT'], 'api/invoices/{invoice}', "{$ns}\\OrderController@edit"),
    ]))->toBe([
        "PUT api/orders/{order} checks an ability named at runtime, [...\$abilities], in {$ns}\\OrderController::update()",
        "POST api/orders/spread checks an ability named at runtime, \$arguments, in {$ns}\\OrderController::spread()",
    ]);
});

it('reads a route closure and names it by its file and line', function () {
    $ns = policyNamespace();
    $problems = policyProblems($ns, <<<'PHP'
        function closures(): array
        {
            return [
                'view' => fn (Order $order): array => Gate::authorize('view', $order) ? [] : [],
                'delete' => function (Order $order): array {
                    Gate::authorize('delete', $order);

                    return [];
                },
                'nested' => (fn () => fn (Order $order): array => Gate::authorize('delete', $order) ? [] : [])(),
            ];
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/orders/{order}', closureOf("{$ns}\\closures", 'view')),
        route(['DELETE'], 'api/orders/{order}', closureOf("{$ns}\\closures", 'delete')),
        route(['DELETE'], 'api/drafts/{order}', closureOf("{$ns}\\closures", 'nested')),
    ]);
    expect($problems)->toHaveCount(2)
        ->and($problems[1])->toStartWith('DELETE api/drafts/{order} checks delete on')
        ->and($problems[0])->toMatch("#^DELETE api/orders/\\{order\\} checks delete on {$ns}\\\\Order in the closure at app/{$ns}\\.php:\\d+, but {$ns}\\\\OrderPolicy has no delete\\(\\) method$#");
});

it('leaves out web routes, the framework public routes, the fallback and the endpoints publicRoutes lists', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class SessionController
        {
            public function store(): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'dashboard', "{$ns}\\SessionController@store", [], ['web']),
        route(['GET', 'HEAD'], 'up', 'Illuminate\Foundation\Http\HealthCheck@__invoke', [], ['api']),
        route(['GET', 'HEAD'], 'api/{fallbackPlaceholder}', "{$ns}\\SessionController@store", fallback: true),
        route(['POST'], 'api/login', "{$ns}\\SessionController@store"),
        route(['GET', 'POST'], 'api/session', "{$ns}\\SessionController@store"),
    ], ['.cross-stack/standard.json' => manifest(['rules' => ['SEC-005' => ['publicRoutes' => ['POST api/login', 'GET api/session']]]])]))->toBe([
        'POST api/session checks no policy ability: none in its middleware, in '.$ns.'\SessionController@store or in the authorize() of a form request it takes',
    ]);
});

it('excuses an allowlisted endpoint and reports an entry that excuses nothing', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function store(): array { return []; }
        }
        PHP, fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\OrderController@store"),
        route(['POST'], 'api/orders/import', "{$ns}\\OrderController@store"),
    ], ['.cross-stack/allowlists/SEC-004.json' => allowlistOf('SEC-004', 'POST api/orders', 'POST api/gone')]))->toBe([
        'POST api/orders/import checks no policy ability: none in its middleware, in '.$ns.'\OrderController@store or in the authorize() of a form request it takes',
        '.cross-stack/allowlists/SEC-004.json: the entry for POST api/gone excuses nothing; remove it',
    ]);
});

it('reports a route whose controller method does not exist as checking no ability', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, '', fn (string $ns): array => [
        route(['POST'], 'api/orders', "{$ns}\\Missing@store"),
    ]))->toBe([
        "POST api/orders checks no policy ability: none in its middleware, in {$ns}\\Missing@store or in the authorize() of a form request it takes",
    ]);
});

it('refuses a publicRoutes setting that is not a list of endpoints', function () {
    $ns = policyNamespace();
    policyProblems($ns, '', fn (string $ns): array => [], [
        '.cross-stack/standard.json' => manifest(['rules' => ['SEC-005' => ['publicRoutes' => ['login']]]]),
    ]);
})->throws(ConfigurationError::class, 'rules.SEC-005.publicRoutes[0] must be a string that matches');

it('resolves a finder of a model, a typed property and an injected Gate, and passes an abstract type', function () {
    $ns = policyNamespace();
    expect(policyProblems($ns, <<<'PHP'
        final class OrderController
        {
            public function __construct(private readonly GateContract $gate, private readonly Invoice $invoice) {}

            public function show(int $id): array
            {
                Gate::authorize('view', Order::findOrFail($id));
                Gate::authorize('update', Order::query()->where('id', $id)->firstOrFail());

                return [];
            }

            public function invoice(): array
            {
                Gate::authorize('view', Invoice::query()->latest()->first());

                return [];
            }

            public function property(): array
            {
                Gate::authorize('view', $this->invoice);

                return [];
            }

            public function injected(Request $request, Order $order): array
            {
                abort_if($this->gate->forUser($request->user())->denies('archive', $order), 404);
                app(GateContract::class)->authorize('update', $order);

                return [];
            }

            public function base(Model $model, Authenticatable $user): array
            {
                Gate::authorize('archive', $model);
                Gate::authorize('archive', $user);

                return [];
            }

            public function unstated(Order $order): array
            {
                Gate::authorize('archive', $order->user());
                Gate::authorize('archive', $this->user());
                Gate::authorize('archive', Report::first());

                return [];
            }
        }
        PHP, fn (string $ns): array => [
        route(['GET', 'HEAD'], 'api/orders/{id}', "{$ns}\\OrderController@show"),
        route(['GET', 'HEAD'], 'api/invoices/latest', "{$ns}\\OrderController@invoice"),
        route(['GET', 'HEAD'], 'api/invoices/current', "{$ns}\\OrderController@property"),
        route(['POST'], 'api/orders/{order}/archive', "{$ns}\\OrderController@injected"),
        route(['POST'], 'api/models/{model}', "{$ns}\\OrderController@base", [AUTHORIZE.':archive,model']),
        route(['POST'], 'api/orders/{order}/unstated', "{$ns}\\OrderController@unstated"),
    ]))->toBe([
        "GET api/invoices/latest checks view on {$ns}\\Invoice in {$ns}\\OrderController::invoice(), which has no policy",
        "GET api/invoices/current checks view on {$ns}\\Invoice in {$ns}\\OrderController::property(), which has no policy",
        "POST api/orders/{order}/archive checks archive on {$ns}\\Order in {$ns}\\OrderController::injected(), but {$ns}\\OrderPolicy has no archive() method",
        "POST api/models/{model} checks archive on {$ns}\\User in {$ns}\\OrderController::base(), but {$ns}\\UserPolicy has no archive() method",
    ]);
});

it('resolves a route parameter through an explicit binding, and passes one a callback binds', function () {
    $ns = policyNamespace();
    $code = <<<'PHP'
        final class UpdateOrder extends FormRequest
        {
            public function authorize(): bool
            {
                return $this->user()->can('update', $this->route('order')) && $this->user()->can('update', $this->draft);
            }
        }

        final class OrderController
        {
            public function update(UpdateOrder $request, string $order): array { return []; }

            public function show(string $invoice): array { return []; }
        }
        PHP;
    $routes = fn (string $ns): array => [
        route(['PUT'], 'api/orders/{order}', "{$ns}\\OrderController@update"),
        route(['GET', 'HEAD'], 'api/invoices/{invoice}', "{$ns}\\OrderController@show", [AUTHORIZE.':view,invoice']),
    ];
    expect(policyProblems($ns, $code, $routes, bindingFor: fn (string $parameter): ?string => match ($parameter) {
        'order' => "{$ns}\\Order",
        'invoice' => '',
        default => null,
    }))->toBe([]);
    $other = policyNamespace();
    expect(policyProblems($other, $code, $routes, bindingFor: fn (string $parameter): ?string => $parameter === 'order' ? "{$other}\\Invoice" : null))->toBe([
        "PUT api/orders/{order} checks update on {$other}\\Invoice in {$other}\\UpdateOrder::authorize(), which has no policy",
        'GET api/invoices/{invoice} checks view on the route parameter invoice in its can middleware, which its action does not bind to a model',
    ]);
});

it('reads the model class of an explicit binding from the router\'s binder', function () {
    $class = 'App\Models\Order';
    expect(PolicyAbilities::explicitBinding(null))->toBeNull()
        ->and(PolicyAbilities::explicitBinding(RouteBinding::forModel(null, $class)))->toBe($class)
        ->and(PolicyAbilities::explicitBinding(fn (string $value): string => $value))->toBe('')
        ->and(PolicyAbilities::explicitBinding(function (string $value) use ($class): array {
            return [$class, $value];
        }))->toBe('')
        ->and(PolicyAbilities::explicitBinding('App\Binders\OrderBinder@bind'))->toBe('');
});
