---
status: proposed
gates: none
date: 2026-11-25
decision-makers: Qusai Abdullah
---

# A model that guards only its key is checked against the columns the server owns

## Context and Problem Statement

[0047](0047-model-conventions.md) allows two mass-assignment postures. A model either lists its
fillable attributes, or it guards only its key together with a package. In the package, middleware
strips the server-owned fields from the input of the API group, a creating hook stamps them from the
authenticated context, and writes read validated input only. Rule SEC-014 holds the package
together. 0047 planned its test only with the tenancy module, around a configured base model, and
left the package without the module to review.

On the five calibration apps the short posture is common, and none of them has the tenancy module.
Koel guards ten models by their key and leaves fourteen unguarded. Pixelfed gives 69 models an
empty `$guarded`, and BookStack one. Koel's and Pixelfed's models extend Eloquent's `Model`
directly, so a test of a base model would read none of them.

What does the SEC-014 test read, and how does it decide that a model has the package?

## Decision Drivers

- A gate reads what the framework runs ([0112](0112-route-gates.md)). For a model that is its
  guard, its table and its creating event. For a route it is the middleware a request passes
  through.
- A rule's listed evasions are few and named ([0004](0004-fail-then-pass.md)). "A model that
  extends `Model` directly" would cover most of the corpus.
- A protection the project writes is checked by what it does, not by its name, so that a project
  may keep its own middleware or hook.
- The gate package stays free of the framework ([0017](0017-vendored-gate-packages.md)). The test
  asks Laravel through callbacks, as the route gates do.

## Considered Options

- A test of the configured base model, with the tenancy module only
- A test of every model the app autoloads, by what the package does, without a module
- A PHPStan rule on each model class

## Decision Outcome

Chosen option: "A test of every model the app autoloads, by what the package does, without a
module". The short posture is as dangerous without tenants. An owner's id is a server-owned column
in any app that has users.

- **Server-owned columns.** `rules.SEC-014.serverOwnedFields` names each column the server owns,
  with the attribute of the authenticated user that supplies it, as in `{"user_id": "id"}`. A
  column that the server sets in another way, such as a status, is outside this rule.
- **Models.** The kit's test `[SEC-014] a key-only guarded model has the strip middleware,
creating hook and validated writes` parses the PSR-4 directories of `composer.json` for the
  concrete Eloquent models. A model guards only its key when its fillable list is empty and it
  guards its key or nothing, which covers `#[Guarded(['id'])]`, `$guarded = []` and
  `#[Unguarded]`. It also does when `Model::unguard()` ran while the app booted. A model that
  guards a longer list is outside the rule. When no model guards only its key, the test passes
  with no setting.
- **The package.** When a model guards only its key, the test fails unless all of the following
  hold:
  - the manifest names at least one server-owned column;
  - the kit's SEC-013 test is in place, so writes read validated input
    ([0114](0114-request-authorization-and-raw-input-gates.md));
  - every write route passes through the strip middleware. That is `rules.SEC-014.stripMiddleware`
    or a subclass, `App\Http\Middleware\StripServerOwnedFields` by default. Its copy on the route,
    with the route's parameters, must remove each server-owned field from a request's body, its
    query string and a JSON body. Write routes are scoped as SEC-013 scopes them;
  - each such model, created while a user is authenticated, gets each server-owned column of its
    table from that user's attribute. The test runs the migrations to read the table, then fires
    the model's `saving` and `creating` events without writing a row.
- **The kit's implementation.** The kit ships `StripServerOwnedFields`, which takes the fields as
  its parameters, and the trait `StampsServerOwnedFields`. A model, usually through its base
  model, returns its server-owned columns from `serverOwnedFields()`. `adopt` copies both when a
  model guards only its key, and the project owns them afterwards. The test checks behaviour, so a
  project may replace either.
- **Nested keys.** The middleware removes top-level fields only. A nested `user_id` may be
  legitimate, as in a list of members. Stripping the tenant column at every depth is BE-100's
  concern, with the tenancy module ([0057](0057-tenancy-module.md)).
- **Tenancy.** The creating hook's refusal of a foreign tenant id is SEC-069's, with the tenancy
  module. SEC-014 does not depend on the module.
- **Exceptions.** A route or a model that is not covered yet gets a dated entry that names the
  route's endpoint or the model's class.
- **Label.** GUARDED. The registry lists five evasions:
  - a model outside the PSR-4 directories;
  - `Model::unguarded()` while a request is handled;
  - a model whose table the test database lacks;
  - a nested server-owned field;
  - a route that the tests do not register.
- This amends [0047]. The test runs without the tenancy module, reads every model instead of a
  base model, and checks the package by its behaviour.

### Consequences

- Good, because a model that extends Eloquent's `Model` directly is read like any other, and so is
  an app that unguards every model at boot.
- Good, because a middleware that is registered but keeps a field fails, and so does a creating
  hook that stamps from somewhere other than the user.
- Bad, because the test runs the migrations and fires model events, so a hook that needs other
  state can throw. Such a model gets an entry, and the test names what it threw.
- Bad, because the server-owned columns are named in three places: the manifest, the
  middleware's parameters and the models' `serverOwnedFields()`. The test fails when they drift
  apart.

### Confirmation

The violation fixture fails and its clean overlay passes ([0004]). In the fixture,
`bootstrap/app.php` no longer prepends the strip middleware to the api group.

- The gate package's tests cover each posture, the option readers, model discovery under PSR-4
  directories, each kind of finding and the allowlist. They kill 36 of 38 hand mutants. Both
  survivors only save work: one skips the middleware lookup on a route that does not write, the
  other skips parsing a file without the keyword `extends`.
- `test/scripts/plugin/laravel-gates.test.mjs` runs the test in a Laravel 13 app on 16 cases,
  including one for each listed evasion. They include a project's own middleware that keeps the
  query string, `Model::unguard()` at boot, and an emptied SEC-013 test.
- The clean overlay adds the kit's middleware and trait as `adopt` will, and the laravel host's
  tests run the kit's whole `check` in its work directory: Pint, PHPStan at level 8 and every
  Pest gate.
- **Calibration, read-only.** A static read of the five apps' PSR-4 directories finds 292 concrete
  models. The models that guard only their key or nothing are Koel's 24, Pixelfed's 69 and
  BookStack's one (`Watch`). By the rule's definition all 94 are true positives: none of the three
  apps has a strip middleware, and no creating hook or observer of theirs stamps a user column.
  Firefly III and Monica list fillable attributes or guard every attribute, and pass.
  `Model::unguard()` appears only in the seeders of BookStack and Koel, which the tests do not run
  at boot. Each of the three apps needs the setting, one middleware line in `bootstrap/app.php` and
  the trait on its models, or entries.

## Pros and Cons of the Options

### A test of the configured base model, with the tenancy module only

- Good, because the test reads one class.
- Bad, because a model that extends `Model` directly escapes, and so does every app without the
  module, which on the corpus is every app.

### A test of every model the app autoloads, by what the package does, without a module

- Good, because each model that guards only its key is read, and the package is judged by what it
  does.
- Bad, because the test needs the migrated schema and fires model events.

### A PHPStan rule on each model class

- Good, because a missing trait would be reported at the model's line.
- Bad, because PHPStan cannot see the middleware a route runs, or what a hook stamps at run time.

## More Information

- Eloquent mass assignment: <https://laravel.com/docs/13.x/eloquent#mass-assignment>.
- Model events: <https://laravel.com/docs/13.x/eloquent#events>.
- Middleware parameters: <https://laravel.com/docs/13.x/middleware#middleware-parameters>.
- Related: [0005](0005-explicit-exceptions.md), [0017], [0044](0044-form-request-validation.md),
  [0057], [0112], [0114].
- Governs: how SEC-014 is checked.
