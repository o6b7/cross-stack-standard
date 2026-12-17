# Laravel track

Rules for a Laravel JSON API: quality floor, routing, validation, authorization, serialization,
layering, models, lists, jobs, files and logging. Rules marked Tier 1 apply to every project with
the Laravel track; the others apply once the project declares Tier 2. Module rules live in their own
references: [api-contract.md](api-contract.md) (response path, problem details, the OpenAPI export),
[tenancy.md](tenancy.md), [i18n-rtl.md](i18n-rtl.md) and, for the observability module planned after
1.0, [security.md](security.md). A rule marked _off by default_ applies only once the project
switches it on. The manifest has no per-rule switch yet, so treat such a rule, and the parts of the
patterns below that name it, as advice unless the user asks for it.

## Rules

### Quality floor and tests

- **BE-001** Declare `strict_types=1` in every namespaced PHP file _(Tier 1)_
- **BE-002** Format PHP with Pint against a committed configuration that names its preset _(Tier 1)_
- **BE-003** Pass Larastan at the project's level, with every parameter, return and property typed _(Tier 1)_
- **BE-004** Keep the effective Larastan level, analysed paths and unmatched-ignore reporting at the floor _(Tier 1)_
- **BE-005** Never let the PHPStan baseline grow _(Tier 1)_
- **BE-006** Never lower the PHPStan level, and raise it by the recorded due date
- **BE-007** Pass the Pest php preset: no debug, diagnostic or raw output calls such as `var_dump`, `dump` or `echo`
- **BE-008** Leave no untracked TODO, FIXME, HACK or XXX marker: each one carries a ticket reference
- **BE-009** Commit no commented-out PHP code
- **BE-010** Document in `.env.example` every `env()` key that project config files read
- **BE-011** Run the test suite against uncached configuration
- **BE-012** Pin a hermetic test environment in `phpunit.xml` with `force="true"`
- **BE-013** Meet the configured backend test-coverage floor _(Tier 1)_
- **BE-014** Add no new PHP copy-paste clones beyond the committed jscpd baseline
- **BE-022** Exercise every API route in at least one feature test
- **BE-097** Name regression tests after the invariant they protect
- **BE-098** Write every inline PHPStan suppression as `@phpstan-ignore` with an identifier and a reason _(Tier 1)_
- **BE-107** Fail the test run on incomplete and risky tests _(Tier 1)_
- **SEC-071** Ship the mandated auth and authorization suites complete, with no todo, skipped or incomplete test
- **CI-001** Run format, analysis, tests with the coverage floor and baseline growth in the Laravel chain _(Tier 1)_
- **I18N-009** Leave no server locale plumbing behind while the i18n module is off _(Tier 1)_

### Routing

- **BE-015** Serve every API route under a version prefix _(off by default)_
- **BE-016** Shape API URIs as kebab-case plural resources, with state transitions as POST sub-resource verbs _(off by default)_
- **BE-017** Route every request to a controller action; no route closures
- **SEC-002** Map GET and HEAD routes only to index, show, web create or edit, or allowlisted read actions _(Tier 1)_

### Requests and validation

- **BE-018** Type the input of every POST, PUT and PATCH action as a FormRequest
- **BE-019** Keep validation in FormRequests; no inline validation in the HTTP layer
- **BE-020** Name store and update requests `Store{Model}Request` and `Update{Model}Request`
- **BE-058** Set server-derived fields in `prepareForValidation()`, never from client input
- **BE-059** Keep wire field names equal to storage column names
- **BE-060** Keep FormRequest `messages()` keys matched to rules that exist
- **SEC-013** Persist only validated input in write actions, never raw request input _(Tier 1)_
- **SEC-014** Pair a key-only guarded model with the strip middleware, creating hook and validated writes _(Tier 1)_

### Authentication and authorization

- **BE-021** Authorize each endpoint at exactly one site with exactly one policy ability
- **BE-051** Decide single-record access in policies and list visibility in a scope that mirrors them
- **SEC-003** Declare `authorize()` in every FormRequest and never return a constant true from it _(Tier 1)_
- **SEC-004** Resolve every non-public route to an existing policy ability, and allowlist public routes _(Tier 1)_
- **SEC-005** Require authentication on every non-public API route _(Tier 1)_
- **BE-023** Answer failed logins with one generic problem detail
- **SEC-009** Return the access token at the documented response path from the token login route _(off by default)_
- **SEC-010** Revoke the current access token on logout _(Tier 1; off by default)_
- **SEC-011** Give access tokens a finite expiration at or below the configured bound _(Tier 1; off by default)_

### Responses

- **BE-024** Declare an allowed response type as the return type of every controller action
- **BE-049** Serialize models only through API Resources in the HTTP layer
- **BE-050** Define each wire shape once: one Resource per shape, summary Resources for nested relations
- **SEC-012** Expose no exception message, class or trace in error responses when debug is off _(Tier 1)_

### Layering

- **BE-029** Never service-locate outside service providers: no `app()`, `resolve()`, `App::make` or container calls
- **BE-030** Add no pass-through layers: single-step CRUD and list queries stay in the controller
- **BE-031** Add a service only for a domain rule used outside HTTP; make shared multi-step writes Actions
- **BE-032** Add no repository or speculative layer classes (Repository, Manager, Handler, UseCase, Interactor)
- **BE-033** Implement every Action as an invokable class in `App\Actions`
- **BE-034** Keep raw SQL, the DB facade and transactions out of the HTTP layer
- **BE-035** Keep services plain classes with no interface and no base class
- **BE-036** Place each kind of class in the namespace the configured placement map assigns it
- **BE-037** Pass the Pest laravel preset: framework class conventions and no `env()` outside config
- **BE-038** Promote and mark readonly every constructor parameter of controllers, services and Actions _(off by default)_
- **BE-039** Keep controllers under the configured line count
- **BE-040** Keep HTTP, validation and response concerns out of models

### Models and enums

- **BE-041** Declare casts in the `casts()` method, not the `$casts` property _(off by default)_
- **BE-042** Name database columns in `snake_case` _(off by default)_
- **BE-043** Cast every status, state, type and role column to a string-backed enum
- **BE-044** Make every enum a native string-backed enum
- **BE-045** Name enum cases in the configured style with `snake_case` backing values _(off by default)_
- **BE-046** Never compare enum-cast attributes to string literals; use the enum
- **BE-047** Keep presentation data such as colors off enums; the API emits semantic state only
- **BE-048** Emit enum values only; never add `*_label` display fields to Resources
- **BE-052** Generate sequential codes with a database sequence or retry on unique violation, never max + 1
- **BE-053** Enable Eloquent strict mode outside production _(off by default)_

### Lists

- **BE-054** Paginate every list (index) route
- **BE-055** Sanitize and hard-cap `per_page`, falling back to the default on invalid input
- **BE-056** Accept only declared filter and sort keys; reject unknown keys with 400 _(off by default)_
- **BE-057** Use one filter idiom per project for list queries

### Rate limiting and unsafe functions

- **SEC-006** Rate-limit every unauthenticated API route with a bounded limiter _(Tier 1)_
- **SEC-007** Rate-limit every mutating authenticated API route with a bounded limiter _(off by default)_
- **SEC-008** Cap attempts per minute on the login, password change and password reset routes
- **SEC-001** Call no insecure PHP functions such as `eval`, `exec`, `md5`, `sha1`, `unserialize` or `rand` _(Tier 1)_

### Background jobs

- **BE-084** Queue every mailable and notification
- **BE-085** Pass identifiers to queued classes, never the authenticated user, the request or closures
- **BE-086** Declare tries or retryUntil, backoff and timeout on every job and queued listener
- **BE-087** Make jobs safe to retry: idempotent, guarded on current state, fast to fail on permanent errors
- **BE-088** Schedule pruning of failed jobs whenever the application has queued classes
- **BE-089** Surface a failed job's owed result to the affected user or tenant _(off by default)_

### Files

- **BE-083** Route all file uploads through the declared upload requests _(off by default)_
- **SEC-022** Give every upload rule a size cap and type and extension allowlists without script formats
- **SEC-023** Enforce the morph map so polymorphic parent types come from an explicit allowlist _(off by default)_
- **SEC-024** Authorize file access by ownership of the file or its parent record, never by login alone
- **SEC-025** Store uploads under the validated extension, never a name derived from the sniffed type

### Logging, health, live data and audit

- **BE-090** Log with a constant message and pass variable data in the context array
- **BE-091** Log ids and stable codes, never models, tenant rows or per-locale column dumps
- **SEC-027** Redact credentials and personal data in every log channel
- **BE-094** Keep the liveness route unauthenticated, dependency-free and free of version detail
- **SEC-029** Put readiness checks and infrastructure detail behind operator authorization
- **BE-095** Poll for live surfaces; add server broadcasting packages only with a recorded decision
- **SEC-030** Make broadcast channels private and authorized, and tenant-scoped with the tenancy module
- **BE-096** Record audit events only through the audit-trail mechanism declared in the stack table

## Sanctioned patterns

**Thin controller** ([ADR 0040][0040], [ADR 0043][0043], [ADR 0044][0044], [ADR 0045][0045]).
Single-step CRUD stays in the controller: `store(StoreOrderRequest $request): OrderResource` returns
`new OrderResource(Order::create($request->validated()))`, and `StoreOrderRequest::authorize()`
returns one policy check such as `$this->user()->can('create', Order::class)`. Without a FormRequest
(index, show, delete) the controller authorizes once with `Gate::authorize()`, the `can` middleware
or `#[Authorize]`.

Gate: the kit's PHPStan configuration includes the gate package's rules (SEC-003, GUARDED, under
the identifier `crossStack.noBareAuthorizeTrue`). They fail a FormRequest that declares no
`authorize()` and an `authorize()` whose every return is the constant `true` as PHPStan infers it,
or `Response::allow()`. A helper typed `bool` that always returns `true` passes, and so does an
`authorize()` inherited from a package's request; the SEC-004 test is the backstop. The request of
a guest route, such as registration, checks `return $this->user() === null;`.

Gate: `tests/Feature/CrossStackStandard/ValidatedInputTest.php` (SEC-013, GUARDED) reads the
action of every POST, PUT, PATCH and DELETE route the app registers, closures inside it included,
and fails raw request input there: `input()`, `all()`, `only()`, `get()`, `string()` and the other
input methods on a typed request, on `request()` or on the Request facade, `request('name')`, a
magic property such as `$request->name`, and `$request['name']`. Read `validated()` or `safe()`
instead. A POST that persists nothing, such as a login, reads `validated()` too. It does not read a
helper or a service the action calls, `query()`, headers, cookies or files; review those by hand.
An existing route that still reads raw input gets a dated entry naming its method and URI in
`.cross-stack/allowlists/SEC-013.json`.

**Action** for a multi-step write that at least two entry points run (HTTP, a job, a command, a
listener) ([ADR 0041][0041]): one invokable class in `App\Actions` named verb then noun, constructor
injection only, a validated array or DTO in, models or values out, one transaction inside. With a
single caller it is inlined. **Services** exist only for a domain rule that runs without HTTP (a
state machine, scoring, rendering for an external system): plain classes, no interface, no base
class, with state guards as named predicates (`canCancel()`). No repositories.

```php
final class SubmitOrder // App\Actions, in a file that declares strict_types=1
{
    public function __construct(private readonly StockLedger $ledger) {}

    public function __invoke(Order $order, array $validated): Order
    {
        return DB::transaction(fn (): Order => $this->ledger->reserve($order, $validated));
    }
}
```

**Routing** ([ADR 0042][0042]): every route goes to a controller action, and GET and HEAD never
change state. With the off-by-default URI rules on: `apiPrefix: 'api/v1'` in `withRouting()`
(BE-015); `Route::apiResource()` for kebab-case plural resources, and a state transition as
`POST /api/v1/orders/{order}/submit` served by an invokable controller that calls the transition's
Action (BE-016).

Gate: `tests/Feature/CrossStackStandard/SafeMethodsTest.php` (SEC-002, GUARDED) reads the routes
the app registers when the tests boot it and fails every GET or HEAD route whose action is not
named `index` or `show`, so a closure or an invokable controller fails too. A web route may also
map to `create` or `edit`, the forms `Route::resource()` registers; an API route may not. Routes
whose action a Composer package defines are left out, and so is the fallback route. It cannot see
a write inside an action it accepts, or a route registered only outside the tests; review those
by hand. A GET that changes state by design, such as a signed email-verification link, gets a
dated entry naming its method and URI as `route:list` shows them
(`GET api/v1/email/verify/{id}/{hash}`) in `.cross-stack/allowlists/SEC-002.json`; a route with a
domain is named with it (`GET {account}.example.com/settings`).

**Authentication** ([ADR 0043][0043], [ADR 0112][0112]): every API route sits behind an
authentication middleware, usually `auth:sanctum` on a route group, and answers 401 to a request
without credentials. A route that is public by design, such as login, registration, a password
reset or a JSON fallback (`GET api/{fallbackPlaceholder}`), is listed by its method and URI in
`rules.SEC-005.publicRoutes` of `.cross-stack/standard.json`, and a project's own authentication
middleware, such as an API key check that answers 401, is named in
`rules.SEC-005.authMiddleware`:

```json
{ "rules": { "SEC-005": { "publicRoutes": ["POST api/v1/login", "POST api/v1/password/forgot"] } } }
```

Gate: `tests/Feature/CrossStackStandard/AuthenticationTest.php` (SEC-005, GUARDED) requires an
authentication middleware in the resolved stack of every API route that is not public, sends each
such route a JSON request without credentials, which must get 401 before the action, and fails when
the app registers no API route. An API route is one in the `api` group or under `api/`; the
framework's own public routes, such as the health route and the redirects of `Route::redirect()`,
are left out. It cannot see a route registered only outside the tests or an API route outside both,
and it sends one request, so review a middleware that lets some requests through. A listed public
route that is not an unauthenticated API route fails it. A route that should require authentication
but does not yet gets a dated entry naming its method and URI in
`.cross-stack/allowlists/SEC-005.json`.

**Resources** ([ADR 0045][0045]): `OrderItemResource::collection($this->whenLoaded('items'))` for
collections; `$this->whenLoaded('customer', fn () => new CustomerResource($this->customer))` for a
singular relation; `OrderResource::collection($paginator)` so `links` and `meta` survive; a summary
Resource instead of an inline array for a nested model.

**Models and enums** ([ADR 0046][0046], [ADR 0047][0047]): explicit `$fillable`, or
`$guarded = ['id']` only together with the server-owned-field middleware, a `creating` hook and
validated-only writes (SEC-014); casts
in `casts()` (BE-041, off by default); status-like columns cast to string-backed enums in `App\Enums` and compared by case;
no labels or colors on the wire; eager-load lists as model constants; generated codes from a
sequence or an insert that retries on `UniqueConstraintViolationException`, never `max() + 1`.

Gate: `tests/Feature/CrossStackStandard/ServerOwnedFieldsTest.php` (SEC-014, GUARDED) acts when a
model under the PSR-4 directories guards only its key or nothing (`#[Guarded(['id'])]`,
`$guarded = []`, `#[Unguarded]`, or `Model::unguard()` at boot). It then requires the columns the
server owns in `rules.SEC-014.serverOwnedFields`, each with the user's attribute that supplies it
(`{"user_id": "id"}`), the SEC-013 test, the strip middleware on every write route
(`$middleware->api(prepend: [StripServerOwnedFields::class.':user_id'])`), which must remove each
field from the body, the query string and a JSON body, and a creating hook that stamps each such
column of the model's table from the authenticated user: the kit's `StampsServerOwnedFields` trait
with `serverOwnedFields()`. A nested key such as `order.user_id` is not stripped; review it. A route
or model not covered yet gets a dated entry in `.cross-stack/allowlists/SEC-014.json`.

**Lists** ([ADR 0049][0049]): every index paginates; `per_page` is validated and clamped, falling
back to the default; declared filters and sorts only, with unknown keys answered with 400 once
BE-056 (off by default) is on. If
`spatie/laravel-query-builder` is installed it is the idiom; otherwise a `when()` chain over
validated parameters.

**Jobs** ([ADR 0055][0055]): mail and notifications implement `ShouldQueue`; jobs receive
identifiers (a model counts), never the request, the guard's user or a closure; each job declares
`tries` or `retryUntil()`, a backoff and a timeout below the connection's `retry_after`; jobs are
idempotent and re-check state; `queue:prune-failed` is scheduled; with BE-089 (off by default),
`failed()` tells the user a result is not coming.

**Logging** ([ADR 0088][0088]): `Log::info('Order submitted', ['order_id' => $order->id])`: a
constant message, identifiers in the context, never models or row dumps; a redaction processor on
every channel through `tap`.

**Quality and tests** ([ADR 0036][0036], [ADR 0038][0038], [ADR 0039][0039], [ADR 0090][0090]): Pest
with the `php`, `security` and `laravel` presets; architecture tests in `tests/Unit/ArchTest.php`,
each name starting with its rule ID in brackets; Larastan at level 8 for greenfield (`app`,
`database`, `routes`, `tests`) or 6 plus a shrink-only baseline for brownfield, with
`reportUnmatchedIgnoredErrors` and `reportIgnoresWithoutComments` on; `failOnIncomplete` and
`failOnRisky` on the root `<phpunit>` element; every `<env>` the suite relies on carries
`force="true"`; route-coverage and policy-ability meta-tests; scenario tests named after the
invariant they protect.

**Gate tests** ([ADR 0004][0004], [ADR 0021][0021]): the kit's Pest gates live in
`tests/Unit/ArchTest.php`, `tests/Unit/CrossStackStandard/` and
`tests/Feature/CrossStackStandard/`, each named after its rule ID in brackets, so
`php vendor/bin/pest --filter BE-001` runs one. A failure names the file or the response that
breaks the rule: fix the code, or ask the user before adding a dated entry to
`.cross-stack/allowlists/<RULE-ID>.json`. Never edit a gate test; the hooks ask before anyone does.

**Strict types** ([ADR 0089][0089], [ADR 0111][0111]): a namespaced PHP file declares strict types
before any other statement, and `pint` adds the declaration where it is missing:

```php
<?php

declare(strict_types=1);

namespace App\Actions;
```

Gate: `tests/Unit/CrossStackStandard/StrictTypesTest.php` (BE-001, FORCED) reads every PHP file
that Pint formats with PHP's tokenizer, files of functions included. A brownfield file that stays
loose has a dated entry naming its path in `.cross-stack/allowlists/BE-001.json` until it is
converted; an entry that excuses no file fails the test.

**Rate limits and status codes** ([ADR 0050][0050], [ADR 0112][0112]): a named limiter on every
unauthenticated route, public-by-design routes included, and on every mutating authenticated route
once SEC-007 (off by default) is on; strict attempt caps on login and password routes, and the
throttle headers kept so `Retry-After` reaches the client. `$middleware->throttleApi()` adds
`throttle:api` to the api group, and Laravel defines no `api` limiter, so the app defines it:

```php
RateLimiter::for('api', fn (Request $request): Limit => Limit::perMinute(60)
    ->by($request->user()?->id ?: $request->ip()));
RateLimiter::for('login', fn (Request $request): Limit => Limit::perMinute(5)
    ->by($request->string('email')->lower().'|'.$request->ip()));
```

The status vocabulary is in [api-contract.md](api-contract.md); failed logins get one generic
answer whatever the cause.

Gate: `tests/Feature/CrossStackStandard/RateLimitsTest.php` (SEC-006, GUARDED) resolves each
throttle of every unauthenticated API route for a request without credentials, as the framework
does, and fails a route with no throttle, one whose limits set no limit, such as `Limit::none()`
or a decay under one second, which the framework never counts, and one whose limiter is not
defined. It cannot judge a limit too high to matter, a key that gives every request its own bucket
or an `after()` callback that counts no response; review those by hand. A route without a limit
for now, such as a webhook that checks a signature instead, gets a dated entry naming its method
and URI in `.cross-stack/allowlists/SEC-006.json`.

**Unsafe functions** ([ADR 0036][0036]): no `eval`, shell execution, `unserialize` or `extract`
in application code. Random values come from `random_int()` or `Str::random()`, and a digest that
protects nothing, such as a cache key or an ETag, uses `hash('xxh128', $body)` instead of `md5()`.
Factories and seeders may use `rand()` and `shuffle()` for sample data.

Gate: `tests/Unit/ArchTest.php` (SEC-001, GUARDED) runs Pest's security preset over the classes
of the application's Composer namespaces. It does not see routes, config, migrations, files of
functions or a call through `call_user_func()`; review those by hand. A brownfield hit gets a dated
entry naming its class or namespace in `.cross-stack/allowlists/SEC-001.json`.

**Error responses** ([ADR 0053][0053]): with debug off, an error response names no exception
message, class, file or trace. Laravel's default handler already answers a server error with
`{"message": "Server Error"}`, and a renderer in `withExceptions()` builds its body from fixed
text, never from `$e->getMessage()`. Laravel passes an HTTP exception's message through, so
`abort()` takes a fixed message, and the 404 for a missing model, which names the model class,
gets one of its own:

```php
$exceptions->render(function (NotFoundHttpException $e, Request $request) {
    if ($request->is('api/*')) {
        return response()->json(['message' => 'Not found.'], 404);
    }
});
```

Gate: `tests/Feature/CrossStackStandard/ErrorResponsesTest.php` (SEC-012, GUARDED) raises a
runtime and a query exception through an `api/` route and a web route and checks the JSON, HTML
and any-format answers. It raises no HTTP exception, so it misses the two leaks above.

## Status

Seventeen rules in this file have gates that the Laravel kit ships, as Pest tests, PHPStan rules,
project-tool checks and steps of its CI workflow: BE-001 and BE-098 are FORCED, and SEC-001,
SEC-002, SEC-003, SEC-004, SEC-005, SEC-006, SEC-012, SEC-013, SEC-014, I18N-009, BE-002, BE-003,
BE-004, BE-005 and BE-107 are GUARDED, with the known
evasions that `node "${CLAUDE_PLUGIN_ROOT}/scripts/rules.mjs" show <ID>` lists. BE-004, BE-005,
BE-098 and BE-107 are checks of `.cross-stack/bin/cross-stack.mjs`, which the kit's `composer
standard` script runs inside `composer check`: `check-phpstan-config` (the level floor, the analysed
paths and exclusions, and ignore comments), `check-baselines phpstan` (the error budget, baseline and
inline ignores together, never grows since the last commit, or since the base branch when CI passes
`--base`) and `check-security-suites runner-flags` (incomplete and risky tests
fail the run). Regenerate a baseline with `composer baseline:update`, never by hand. A gate enforces
its rule only in a project that has its test, PHPStan rule or check, which `adopt` installs:
`node "${CLAUDE_PLUGIN_ROOT}/scripts/kit.mjs" status --root .` lists each gate as `ok` or `miss`.
Check that before calling a rule enforced, and review the evasions by hand. The other rules here are REVIEW
guidance: apply them when writing and reviewing code, and do not describe them as enforced by a
gate. Their Pest tests, custom PHPStan rules, reflection meta-tests and CI steps arrive in later
0.x releases; until then the hooks and the project's own Pint, Larastan and Pest runs are the only
mechanical checks. `enforcement` in `${CLAUDE_PLUGIN_ROOT}/data/rules.json` is authoritative for
each ID.

## Decision records

- [ADR 0004][0004]: Fail-then-pass: every gate is proven against a clean and a violation fixture
- [ADR 0021][0021]: Gate-file protection: PreToolUse ask, permission rules and CODEOWNERS, labelled GUARDED
- [ADR 0036][0036]: Pest replaces the PHPUnit runner; architecture presets
- [ADR 0038][0038]: Larastan levels with a shrink-only baseline
- [ADR 0039][0039]: Backend testing floor: meta-tests, invariant-named scenarios and security suites that fail when empty
- [ADR 0040][0040]: Backend layering: thin controllers, disciplined services, no repositories
- [ADR 0041][0041]: One sanctioned Action pattern for reusable multi-step writes
- [ADR 0042][0042]: API routing: URI-versioned, resourceful and controller-only
- [ADR 0043][0043]: Authorization: a single site and a single policy ability for each endpoint
- [ADR 0044][0044]: Request validation: Store and Update FormRequests; wire names equal storage names
- [ADR 0045][0045]: API Resources are the only model-to-JSON layer
- [ADR 0046][0046]: Enums: string-backed, value-only on the wire, no presentation data
- [ADR 0047][0047]: Model conventions: a complete mass-assignment posture, casts() and race-safe generated codes
- [ADR 0049][0049]: Server-driven collections: declared filters and sorts, capped pages, no client pagination over a server page
- [ADR 0050][0050]: Every unauthenticated and every mutating API route is rate-limited
- [ADR 0053][0053]: Errors as RFC 9457 problem details with an errors extension for validation
- [ADR 0055][0055]: Background job conventions: queue slow work, pass identifiers, declare a retry policy
- [ADR 0088][0088]: Structured and redacted logging
- [ADR 0089][0089]: Formatter configuration is explicit and pinned; PHP declares strict types
- [ADR 0090][0090]: CI contract: a reusable per-track workflow that runs exactly the check members
- [ADR 0111][0111]: BE-001 reads strict types with PHP's tokenizer, not Pest's toUseStrictTypes() (proposed)
- [ADR 0112][0112]: The route gates read Laravel's route table, and public API routes are listed in the manifest (proposed)

[0004]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0004-fail-then-pass.md
[0021]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0021-gate-file-protection.md
[0036]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0036-pest-replaces-phpunit-runner.md
[0038]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0038-larastan-levels-shrink-only-baseline.md
[0039]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0039-backend-testing-floor.md
[0040]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0040-backend-layering.md
[0041]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0041-action-pattern.md
[0042]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0042-api-routing.md
[0043]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0043-single-authorization-site.md
[0044]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0044-form-request-validation.md
[0045]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0045-resources-only-serialization.md
[0046]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0046-enums-on-the-wire.md
[0047]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0047-model-conventions.md
[0049]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0049-server-driven-collections.md
[0050]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0050-rate-limiting.md
[0053]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0053-rfc-9457-problem-details.md
[0055]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0055-background-jobs.md
[0088]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0088-structured-redacted-logging.md
[0089]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0089-formatter-config-and-strict-types.md
[0090]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0090-ci-contract.md
[0111]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0111-strict-types-token-scan.md
[0112]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0112-route-gates.md
