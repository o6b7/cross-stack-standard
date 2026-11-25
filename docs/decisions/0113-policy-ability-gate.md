---
status: proposed
gates: none
date: 2026-11-25
decision-makers: Qusai Abdullah
---

# The policy-ability gate reads each route's source and checks the models the source states

## Context and Problem Statement

SEC-004 requires every non-public API route to resolve to a policy ability that its model's policy
defines ([0043](0043-single-authorization-site.md)). That record chose a route-table meta-test
that "extracts the ability and model from the FormRequest, the controller's `Gate` calls, the `can`
middleware or the attribute", and it sends an ability that the test cannot resolve to an
allowlist. Building the gate on Laravel 13 ([verified-versions.md](../maintainers/verified-versions.md))
and running it on five open-source apps raised three questions that the record leaves open:

- **How the abilities are read.** Reflection gives the middleware and the parameters of an action,
  but not the calls in its body, and a test that searches the source text for `authorize(` finds
  calls in comments and strings, and misses `Gate::forUser($user)->denies()` and an injected
  `Gate` contract.
- **What a model is.** The framework finds a policy by the class of the first argument after the
  ability. The source states that class for a class constant, a typed parameter, a bound route
  parameter or `Order::findOrFail()`, but not for a model that a repository, a relation or a loop
  returns. On the five apps, about 28 checks passed such a model, and each would have needed a
  dated entry for a check that the app does make.
- **Which routes.** SEC-005 already decides which API routes are public by design
  ([0112](0112-route-gates.md)); a second list for SEC-004 would drift from it.

How does the gate read a route's abilities and their models, so that a check the app makes passes,
a check that no policy decides fails, and a model the source does not state costs no entry?

## Decision Drivers

- A gate reads what the framework runs: the middleware stack it resolves, and the action and form
  request it calls ([0112]).
- A check that names no ability in the source, or no model, has no policy method to verify.
- An allowlist entry marks an exception that should end ([0005](0005-explicit-exceptions.md)); a
  correct check whose model the gate cannot name is not one.
- The gate package stays free of the framework ([0017](0017-vendored-gate-packages.md)); a parser
  that every app with Pest already installs is not a new dependency for the app.

## Considered Options

- Reflection and a text search of each action's source
- A parsed reading in which every model the gate cannot resolve fails
- A parsed reading in which a model the source does not state passes

## Decision Outcome

Chosen option: "A parsed reading in which a model the source does not state passes", because it
is the only option under which every check that the five apps make on a model of their own passes
without an entry, while a missing policy method on any model the source states still fails.

- **Routes.** The gate checks the routes that SEC-005 checks: API routes that are not the
  framework's own public routes and that `rules.SEC-005.publicRoutes` does not list. A route whose
  action a Composer package defines is left out, and so is the fallback route.
- **Sites.** A route's abilities are those of the framework's `Authorize` middleware in its
  resolved stack (`can`, `->can()` and `#[Authorize]`), those its action checks (a controller
  method or a closure, closures inside it included), and those the `authorize()` of each form
  request its action takes checks. The gate package parses each function with nikic/php-parser
  and reads calls of the Gate (`authorize`, `allows`, `denies`, `check`, `any`, `none` and
  `inspect`, on the facade, `Gate::forUser()`, an injected `Gate` contract and
  `app(Gate::class)`), a controller's `$this->authorize()` and `authorizeForUser()`, and a user's
  `can()`, `cannot()`, `cant()` and `canAny()`. A check in a helper that the action calls is not
  read.
- **Abilities.** Each ability is a string or a constant, an enum case read as the framework reads
  it. An ability computed at runtime fails, as [0043] decided, and so does an ability with no
  model, such as one that `Gate::define()` declares, since no policy decides it.
- **Models.** The gate resolves a model as far as the source states it: a class constant, a class
  name, `new`, a parameter or property typed with a class that can be instantiated, a finder of a
  model class such as `Order::query()->latest()->firstOrFail()`, a variable assigned once from one
  of these, the authenticated user (the request's `user()`, `auth()`, `Auth::user()` or a
  parameter typed with the `Authenticatable` contract, resolved through the default guard's
  provider), and a route parameter that the action binds by its typed parameter or that
  `Route::model()` binds. That class's policy, as `Gate::getPolicyFor()` resolves it, must define
  the ability's method. Any other model, such as one a repository returns or one typed with an
  abstract class, cannot be checked and passes; the registry lists this evasion.
- **Route parameters.** A route parameter that the `can` middleware names must be one the route's
  URI has, and its binding must be known, or the gate fails.
- **Label.** SEC-004 is GUARDED. The registry lists its evasions: a check on a dead branch, an
  ignored `Gate::allows()`, a policy method that grants every caller, a model the source does not
  state, and the routes that a route-table test cannot see ([0112]).
- This amends [0043]: the meta-test reads the action's source as well as the form request; a model
  that the test cannot resolve passes instead of needing an allowlist entry; and public routes come
  from `rules.SEC-005.publicRoutes`, as [0112] decided. Its other decisions stand, including the
  single authorization site, which no gate checks yet.

### Consequences

- Good, because a correct check passes whatever helper returns its model, so an existing app's
  entries list only the routes that no policy decides.
- Good, because a misspelt ability or a missing policy method fails on every model the source
  states, which covers most actions written as the framework documents them.
- Good, because the parser reads code as PHP does, so a comment or a string that mentions
  `authorize()` is not a check.
- Bad, because a check on a model the source does not state passes even when the policy lacks the
  method; the framework then denies the request at runtime, so the defect is a refusal, not a leak.
- Bad, because a route whose action checks its ability in a helper method fails until the action
  checks it directly or the route gets an entry.
- Bad, because the gate reads whether a check exists, not whether its result decides the request.

### Confirmation

The kit's test fails the SEC-004 violation fixture and passes its clean overlay
([0004](0004-fail-then-pass.md)). The gate package's tests cover each site, each kind of model and
each message with stand-in routes, and hand mutants of the reader and the gate are killed by them.
`test/scripts/plugin/laravel-gates.test.mjs` runs the kit's test in a Laravel 13 app on 20 cases:
a missing method, a missing policy, a route with no check, the `can` middleware, the attribute, a
controller's own middleware, a form request, a route parameter that nothing binds, an ability that
`Gate::define()` declares, a runtime ability, a finder, `Route::model()`, the authenticated user,
public and web routes, the fallback, allowlist entries and a case for each listed evasion. Calibrated read-only on BookStack, Firefly III, Koel,
Monica and Pixelfed (1,047 API routes from emulated route tables): every failure is a route that
checks no policy ability, which the apps decide with their own permission systems, and no check
that names a policy ability fails wrongly. GUARDED.

## Pros and Cons of the Options

### Reflection and a text search of each action's source

- Good, because it needs no parser.
- Bad, because a comment or a string that mentions a check passes the route.
- Bad, because it cannot tell which argument is the model, so it cannot check the policy.

### A parsed reading in which every model the gate cannot resolve fails

- Good, because no check escapes the policy test.
- Bad, because a correct check on a model from a repository, a relation or a loop needs a dated
  entry that never ends, which teaches reviewers to renew entries unread.

### A parsed reading in which a model the source does not state passes

- Good, because an entry marks only a route that no policy decides.
- Bad, because the gate trusts the policy of a model it cannot name; the registry lists it as an
  evasion.

## More Information

- Laravel's authorization: <https://laravel.com/docs/13.x/authorization>.
- nikic/php-parser: <https://github.com/nikic/PHP-Parser>.
- Related: [0005], [0017], [0039](0039-backend-testing-floor.md), [0112].
- Governs: how SEC-004 is checked.
