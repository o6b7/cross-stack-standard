---
status: proposed
gates: none
date: 2026-11-25
decision-makers: Qusai Abdullah
---

# Form requests are checked by PHPStan rules, and raw input on the routes that write

## Context and Problem Statement

Two Laravel rules guard the input boundary. SEC-003 bans an `authorize()` that always grants
([0043](0043-single-authorization-site.md)), and SEC-013 bans raw request input in write actions
([0044](0044-form-request-validation.md), [0047](0047-model-conventions.md)). Both records
planned a type-aware custom PHPStan rule ([0037](0037-phpstan-rules-and-reflection-tests.md)). The
SEC-013 rule was to fail raw accessors "in controller write actions".

Both rules were built for Laravel 13 ([verified-versions.md](../maintainers/verified-versions.md))
and run read-only on BookStack, Firefly III, Koel, Monica and Pixelfed. The run raised two
questions:

- **What a write action is.** PHPStan reads one class at a time and cannot see the routes. The
  rule could only guess write actions from method names: every public method except index, show,
  create and edit. On the five apps it reported 1,835 raw reads. 351 of them were in actions that
  only GET or HEAD routes reach, such as `search()` or `getLogin()`. Another 99 were in methods
  that no route reaches. Each of these would have needed an entry for an action that writes
  nothing.
- **What an `authorize()` that always grants is.** The framework treats a form request with no
  `authorize()` as authorized, as it does one that returns `true` or `Response::allow()`.

How do the gates tell a write action from a read action, and which `authorize()` bodies grant
every caller?

## Decision Drivers

- A gate reads what the framework runs: the routes it registers and the actions they call
  ([0112](0112-route-gates.md)).
- An allowlist entry marks an exception that should end ([0005](0005-explicit-exceptions.md)). A
  read action under another name is not one.
- A rule that one class's code decides is cheapest as a PHPStan rule, which reports the file and
  line in the editor and in CI ([0037]).
- The gate package stays free of the framework ([0017](0017-vendored-gate-packages.md)). It already
  parses actions with nikic/php-parser for SEC-004 ([0113](0113-policy-ability-gate.md)).

## Considered Options

- PHPStan rules for both, with write actions guessed from method names
- A PHPStan rule for SEC-003 and a route-table test for SEC-013
- Route-table tests for both

## Decision Outcome

Chosen option: "A PHPStan rule for SEC-003 and a route-table test for SEC-013". An `authorize()`
is decided by its class alone, while a write action is decided by the routes that reach it.

- **SEC-003** is checked by two PHPStan rules in the gate package's extension, which the kit's
  PHPStan configuration includes. Both report under the identifier `crossStack.noBareAuthorizeTrue`.
  - One rule fails an `authorize()` of a form request when every value it returns is the constant
    `true` as PHPStan infers it or is `Response::allow()`. This covers `return true`,
    `return !false`, `return (bool) 1` and a helper whose return type is `true`. An `authorize()`
    that returns nothing denies, and passes.
  - The other rule fails a concrete form request that declares no `authorize()` and inherits none.
  - A form request of a guest route checks that the caller is a guest, as in
    `return $this->user() === null;`.
- **SEC-013** is checked by a Pest test of the kit, `[SEC-013] write routes read only validated
input`, that reads the routes the app registers when it boots for the tests.
  - For each route that takes POST, PUT, PATCH or DELETE, the gate package parses the route's
    action and the closures inside it, and fails each raw read:
    - an input method of the request on a parameter or property typed with the request or a form
      request, on `request()` or on the Request facade: `all`, `input`, `post`, `json`, `get`,
      `only`, `except`, `collect`, `fluent`, `toArray`, `offsetGet`, `str`, `string`, `boolean`,
      `integer`, `float`, `clamp`, `date`, `interval`, `uuid`, `ulid`, `enum`, `enums`, `array`,
      `whenHas`, `whenFilled` and `whenEnum`;
    - `request()` with an argument;
    - a property of the request that its magic getter reads from the input, and
      `$request->request`, the bag of the body;
    - `$request['name']`.
  - `validated()`, `safe()` and what `validate()` returns are validated input.
  - The query string, headers, cookies and uploaded files are not read as input, and neither is
    a helper method or a service that the action calls.
  - A route whose action a Composer package defines is left out, and so is the fallback route. An
    existing route that still reads raw input gets a dated entry that names its endpoint.
  - The HTTP method decides what a write is. A POST route that persists nothing, such as a login
    or a search, reads its input through `validated()` like any other. Every such route takes a
    form request ([0044]), and the gate cannot tell a read from a write.
- **Labels.** Both rules are GUARDED. The registry lists their evasions.
  - SEC-003: a helper, property or closure typed `bool` that always returns `true`, a policy
    ability that grants every caller, and an `authorize()` inherited from a package's form
    request.
  - SEC-013: raw input read in a helper, a service or a job, query-string reads, headers, cookies
    and files, a property read by a computed name, a request in an untyped variable or from the
    container, and routes that the tests do not register.
- This amends [0047]: the raw-input rule is a route-table test, not a PHPStan rule. It also
  amends [0043]: the `authorize()` rule also fails `Response::allow()` and a form request without
  `authorize()`.

### Consequences

- Good, because the gate fails no action that only a GET route reaches. A write route's raw read
  fails wherever its action's name puts it.
- Good, because an action that no route reaches is not read. A dead method needs no entry.
- Good, because SEC-003 reports the line in the editor, as other PHPStan errors do.
- Bad, because SEC-013 does not read the methods and services an action calls. A raw read moved
  into a helper passes, and the registry lists it.
- Bad, because a POST route that writes nothing still fails on a raw read. It reads `validated()`
  instead, which the form request that [0044] requires already provides.

### Confirmation

Each rule's violation fixture fails and its clean overlay passes
([0004](0004-fail-then-pass.md)). SEC-003 runs PHPStan as the kit configures it, and SEC-013 runs
the kit's test.

- The gate package's tests cover each kind of read and each rule's errors and identifier. They
  kill 38 of 39 hand mutants of the SEC-013 reader and gate. The survivor drops the
  Composer-package scope, which no package action in the tests reaches; `RouteEntry`'s tests cover
  that scope.
- `test/scripts/plugin/laravel-gates.test.mjs` runs the SEC-013 test in a Laravel 13 app on 12
  cases, including one for each listed evasion. The PHPStan rules' test data holds a class for
  each SEC-003 evasion, which `test/packages/laravel.test.mjs` checks.
- **Calibration, read-only on BookStack, Firefly III, Koel, Monica and Pixelfed.**
  - SEC-003: four `authorize()` methods always return `true`. Two are base or cron requests and
    two are guest routes, and all four break the rule as written. No form request lacks
    `authorize()`.
  - SEC-013: from emulated route tables, 617 of 1,152 write routes read raw input. Every read is
    an input method or a magic property on a typed request, or `request()` with an argument. 29
    routes could not be read: their action is a closure or is missing from the app's source.

## Pros and Cons of the Options

### PHPStan rules for both, with write actions guessed from method names

- Good, because both rules report in the editor.
- Bad, because a read action under another name fails, and so does a method no route reaches.

### A PHPStan rule for SEC-003 and a route-table test for SEC-013

- Good, because each rule is read where its decision is made: one class for `authorize()`, the
  route table for a write.
- Bad, because SEC-013 reports a route, not a line in the editor.

### Route-table tests for both

- Good, because one kind of gate covers both rules.
- Bad, because a form request that no route takes would escape SEC-003, and a missing
  `authorize()` would need reflection that PHPStan already provides.

## More Information

- Laravel's form request authorization and validated input:
  <https://laravel.com/docs/13.x/validation#authorizing-form-requests>,
  <https://laravel.com/docs/13.x/validation#working-with-validated-input>.
- PHPStan custom rules: <https://phpstan.org/developing-extensions/rules>.
- Related: [0005], [0017], [0037], [0112], [0113].
- Governs: how SEC-003 and SEC-013 are checked.
