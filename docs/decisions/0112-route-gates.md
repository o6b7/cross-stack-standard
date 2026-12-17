---
status: proposed
gates: none
date: 2026-11-22
decision-makers: Qusai Abdullah
---

# The route gates read Laravel's route table, and public API routes are listed in the manifest

## Context and Problem Statement

Three Tier 1 rules check routes. SEC-002 maps GET and HEAD routes only to read actions
([0042](0042-api-routing.md)), SEC-005 requires authentication on every non-public API route
([0043](0043-single-authorization-site.md)), and SEC-006 requires a rate limit on every
unauthenticated API route ([0050](0050-rate-limiting.md)). Their records chose tests over the
registered routes in the kit's Pest suite. Building the gates on Laravel 13
([verified-versions.md](../maintainers/verified-versions.md)) raised four questions that those
records leave open, or settle in a way the gates cannot keep:

- **Which routes are checked.** The records speak of API routes and of the framework's own routes
  without saying how a test tells them apart. The framework's own routes, such as the health check,
  Sanctum's CSRF cookie and broadcasting authentication, must pass on a fresh install wherever the
  app mounts them. [0042] names `index` and `show` for the API's resources, but `Route::resource()`
  also registers GET routes for the create and edit forms of a web app's resources.
- **Where public routes are declared.** [0043] puts public routes such as login in an allowlist
  with a reason and an expiry date ([0005](0005-explicit-exceptions.md)). A login route stays
  public for as long as the API exists, so its entry expires only to be renewed without a decision.
- **What counts as authentication.** A middleware name on a route does not show that a request
  without credentials is refused: a guard can authenticate every request, and projects
  authenticate with middleware of their own, such as an API key check.
- **Which labels hold.** [0050] labels the check of unauthenticated routes FORCED, but a limit can
  be set too high to throttle and a limiter key can give every request its own bucket. SEC-005
  targets FORCED, but no route-table test sees a route that is registered only outside the tests.

How do the route gates choose the routes they check and decide what passes, so that a fresh
install passes, public-by-design routes need no renewal, and each label lists its known evasions?

## Decision Drivers

- A gate reads the routes and their middleware as the framework resolves them, with groups and
  aliases expanded, not as a route file spells them ([0050]).
- A fresh Laravel install with the kit passes, so the framework's own routes need no entry.
- An exception that is permanent by design is configuration; an exception that is meant to end is
  a dated allowlist entry, which fails once it excuses nothing ([0005]).
- A label is FORCED only when no evasion is known; otherwise it is GUARDED and lists the evasions
  ([0002](0002-gates-over-guidelines.md)).
- The gate package stays free of the framework: the kit's tests read the routes and hand it plain
  values, so its own tests need no Laravel app ([0017](0017-vendored-gate-packages.md)).

## Considered Options

- Public routes as dated allowlist entries, as [0043] decided
- A default list of the framework's public routes, and dated entries for the app's own
- Public-by-design routes in the manifest and the framework's routes known by their actions

## Decision Outcome

Chosen option: "Public-by-design routes in the manifest and the framework's routes known by their
actions", because it is the only option under which a fresh install and a login route pass without
entries that expire, while every exception that should end, in any of the three rules, is still a
dated allowlist entry.

- **Route table.** The kit's tests read the routes that Laravel registers when the tests boot the
  app. For each route they hand the gate package its methods, URI, domain and action, whether it is
  the fallback route, its declared middleware, and its resolved stack: the global middleware and
  `Router::gatherRouteMiddleware()`, with groups and aliases expanded into classes and parameters. A
  route is named by its endpoint, its method and its URI as `php artisan route:list` shows them
  (`POST api/v1/login`), with the domain of a route that has one (`GET
{account}.example.com/settings`), so that an entry for one route never covers another; a GET
  covers its HEAD.
- **API routes.** A route is an API route when its declared middleware holds the `api` group or
  its URI is `api` or starts with `api/`.
- **Safe methods (SEC-002).** Every GET and HEAD route maps to an action named `index` or `show`,
  web routes included; a closure or an invokable controller fails. A web route may also map to
  `create` or `edit`, the forms that `Route::resource()` registers; an API route may not, as
  `Route::apiResource()` registers neither. A route whose action a Composer package defines is left
  out, which covers the routes the framework registers itself, and so is the fallback route, which
  answers the requests that no other route matches under whatever action the app gives it. A GET
  that changes state by design, such as a signed email-verification link, gets a dated SEC-002
  entry.
- **Authentication (SEC-005).** An API route is authenticated when its resolved stack holds a
  middleware that implements the framework's `AuthenticatesRequests` contract, as `auth` and
  `auth:<guard>` do, or a class that `rules.SEC-005.authMiddleware` names, subclasses included.
  The test then sends each authenticated route a JSON request without credentials through that
  stack, and the route must answer 401 before its action runs. The gate fails when the app
  registers no API route, because a test that reads no route proves nothing.
- **Public routes.** A route that is public by design, such as login, registration or a password
  reset, is listed in `rules.SEC-005.publicRoutes` of `.cross-stack/standard.json`, with no expiry.
  A listed endpoint that is not an unauthenticated API route of the app fails the gate, so the list
  stays true. The framework's own public routes, the redirects of `Route::redirect()` among them,
  are recognised by their actions wherever they are mounted. A route that should require
  authentication but does not yet gets a dated SEC-005 entry.
- **Rate limits (SEC-006).** Every unauthenticated API route other than the framework's own,
  public-by-design routes included, carries a middleware derived from `ThrottleRequests` whose
  limit is bounded for a request without credentials. The test resolves each throttle as the
  framework does: a named limiter through `RateLimiter` with such a request, otherwise its number
  of attempts and its decay. `Limit::none()` fails, and so does a limit whose decay is under one
  second, for which the framework's cache keeps no count, and a throttle that fails every such
  request, such as one that names a limiter the app does not define. The gate does not require
  the limiter to be named; that part of [0050] stays a review item. An exception, such as a
  webhook that checks a signature instead, gets a dated SEC-006 entry.
- **Labels.** SEC-002, SEC-005 and SEC-006 are GUARDED. Each lists the routes that a route-table
  test cannot see: a route registered only outside the testing environment or behind a setting
  the tests leave off, and, for SEC-005 and SEC-006, an API route outside the api group whose URI
  does not start with `api/`. The registry lists their other evasions.
- This amends [0042] (the routes its safe-methods line covers, and the forms a web route may serve),
  [0043] (public routes in a dated allowlist) and [0050] (the FORCED label of the check of
  unauthenticated routes). Their other decisions stand.

### Consequences

- Good, because a fresh install passes and a login route needs no renewal.
- Good, because the forms of a web resource pass, which a check of `index` and `show` alone fails
  in every web app with resources.
- Good, because an authentication middleware that lets a request without credentials through
  fails, which no check of middleware names can see.
- Good, because a throttle or an authentication middleware added to a group counts, and a limiter
  the app forgot to define fails in the tests before it fails every request in production.
- Bad, because the gates see only the routes registered when the tests boot the app, so a route
  registered only in production escapes all three.
- Bad, because the test sends one request without credentials, so a middleware that lets some
  other request through passes.
- Bad, because SEC-002 reads action names, so a write inside an action it accepts, the fallback
  route's included, passes.
- Bad, because the manifest's public routes are a second place, beside the allowlists, where a
  reviewer reads exceptions; the gate keeps the list true, but its entries do not expire.

### Confirmation

The kit's tests fail the violation fixtures of SEC-002, SEC-005 and SEC-006 and pass their clean
overlays ([0004](0004-fail-then-pass.md)). The gate package's tests cover each class with stand-in
routes, and `test/scripts/plugin/laravel-gates.test.mjs` runs the kit's tests in a Laravel 13 app:
closures, invokable controllers, web routes, the forms of web and API resources, the fallback route
and a route with a domain for SEC-002; a guard that authenticates every request, a middleware that
answers 403, authentication added to the api group, the framework's routes and a redirect under
`api/`, a public QUERY route, routes on a domain and an app with no API route for SEC-005; numeric,
named, failing and unlimited throttles, decays under one second, a redirect, a route on a domain,
and `throttleApi()` with and without its limiter, for SEC-006; and a case for each listed evasion.
`test/packages/laravel.test.mjs` checks that the package refuses exactly the `rules.SEC-005`
settings that `check-standard-config` reports. GUARDED.

## Pros and Cons of the Options

### Public routes as dated allowlist entries, as [0043] decided

- Good, because every exception lives in one kind of file, with a reason and an owner.
- Bad, because a login route's entry expires and is renewed without a decision, which teaches
  reviewers to approve renewals unread.
- Bad, because the framework's own public routes need entries in every project.

### A default list of the framework's public routes, and dated entries for the app's own

- Good, because a fresh install passes.
- Bad, because the list names URIs, so a health check that the app mounts elsewhere needs an entry.
- Bad, because the app's own public-by-design routes still expire.

### Public-by-design routes in the manifest and the framework's routes known by their actions

- Good, because a route that is public by design is stated once, and the gate fails an entry that
  no longer names a public route.
- Good, because the framework's routes are recognised wherever the app mounts them.
- Bad, because the gate package carries the actions of the framework's public routes, which change
  if the framework renames them; `laravel-gates.test.mjs` mounts them under `api/`, so a rename
  fails its run.

## More Information

- RFC 9110, safe methods: <https://www.rfc-editor.org/rfc/rfc9110#section-9.2.1>.
- Laravel's routing, middleware and rate limiting: <https://laravel.com/docs/13.x/routing>,
  <https://laravel.com/docs/13.x/middleware>, <https://laravel.com/docs/13.x/rate-limiting>.
- The behaviour of Laravel 13.43.0 and Sanctum 4.5.0 that this record relies on:
  [verified-versions.md](../maintainers/verified-versions.md).
- Related: [0005], [0017], [0039](0039-backend-testing-floor.md).
- Governs: how SEC-002, SEC-005 and SEC-006 are checked.
