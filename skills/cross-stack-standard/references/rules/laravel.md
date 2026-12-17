<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Laravel rules

Rules for the Laravel track: a JSON API with its architecture, validation, authorization, persistence and tests.

151 rules: 2 FORCED, 15 GUARDED, 134 REVIEW; 115 awaiting promotion to a gated level. Target levels: 44 FORCED, 88 GUARDED, 19 REVIEW. Back to the [rule index](README.md).

One page per rule, `laravel/<ID>.md`, holds its summary, gate, adoption note and known evasions.

| ID | Title | Tier | Enforcement | Target |
| --- | --- | --- | --- | --- |
| [BE-001](laravel/BE-001.md) | Declare strict_types=1 in every namespaced PHP file | 1 | FORCED | FORCED |
| [BE-002](laravel/BE-002.md) | Format PHP with Pint against a committed configuration that names its preset | 1 | GUARDED | GUARDED |
| [BE-003](laravel/BE-003.md) | Pass Larastan at the project's level, with every parameter, return and property typed | 1 | GUARDED | GUARDED |
| [BE-004](laravel/BE-004.md) | Keep the effective Larastan level, analysed paths and unmatched-ignore reporting at the floor | 1 | GUARDED | GUARDED |
| [BE-005](laravel/BE-005.md) | Never let the PHPStan baseline grow | 1 | GUARDED | GUARDED |
| [BE-006](laravel/BE-006.md) | Never lower the PHPStan level, and raise it by the recorded due date | 2 | REVIEW | GUARDED |
| [BE-007](laravel/BE-007.md) | Pass the Pest php preset: no debug, diagnostic or raw output calls such as var_dump, dump or echo | 2 | REVIEW | GUARDED |
| [BE-008](laravel/BE-008.md) | Leave no untracked TODO, FIXME, HACK or XXX marker: each one carries a ticket reference | 2 | REVIEW | GUARDED |
| [BE-009](laravel/BE-009.md) | Commit no commented-out PHP code | 2 | REVIEW | GUARDED |
| [BE-010](laravel/BE-010.md) | Document in .env.example every env() key that project config files read | 2 | REVIEW | GUARDED |
| [BE-011](laravel/BE-011.md) | Run the test suite against uncached configuration | 2 | REVIEW | FORCED |
| [BE-012](laravel/BE-012.md) | Pin a hermetic test environment in phpunit.xml with force="true" | 2 | REVIEW | GUARDED |
| [BE-013](laravel/BE-013.md) | Meet the configured backend test-coverage floor | 1 | REVIEW | GUARDED |
| [BE-014](laravel/BE-014.md) | Add no new PHP copy-paste clones beyond the committed jscpd baseline | 2 | REVIEW | GUARDED |
| [BE-015](laravel/BE-015.md) | Serve every API route under a version prefix | 2 | REVIEW | FORCED |
| [BE-016](laravel/BE-016.md) | Shape API URIs as kebab-case plural resources, with state transitions as POST sub-resource verbs | 2 | REVIEW | GUARDED |
| [BE-017](laravel/BE-017.md) | Route every request to a controller action; no route closures | 2 | REVIEW | FORCED |
| [BE-018](laravel/BE-018.md) | Type the input of every POST, PUT and PATCH action as a FormRequest | 2 | REVIEW | FORCED |
| [BE-019](laravel/BE-019.md) | Keep validation in FormRequests; no inline validation in the HTTP layer | 2 | REVIEW | FORCED |
| [BE-020](laravel/BE-020.md) | Name store and update requests Store{Model}Request and Update{Model}Request | 2 | REVIEW | GUARDED |
| [BE-021](laravel/BE-021.md) | Authorize each endpoint at exactly one site with exactly one policy ability | 2 | REVIEW | GUARDED |
| [BE-022](laravel/BE-022.md) | Exercise every API route in at least one feature test | 2 | REVIEW | GUARDED |
| [BE-023](laravel/BE-023.md) | Answer failed logins with one generic problem detail | 2 | REVIEW | FORCED |
| [BE-024](laravel/BE-024.md) | Declare an allowed response type as the return type of every controller action | 2 | REVIEW | FORCED |
| [BE-025](laravel/BE-025.md) | Build JSON responses only through the sanctioned response path; never hand-roll them | 1 | REVIEW | FORCED |
| [BE-026](laravel/BE-026.md) | Emit the configured success shape exactly: no ad-hoc top-level keys and no double data wrapping | 1 | REVIEW | GUARDED |
| [BE-027](laravel/BE-027.md) | Render every API exception as RFC 9457 problem details from one renderer, with errors on 422 | 1 | REVIEW | GUARDED |
| [BE-028](laravel/BE-028.md) | Use the status vocabulary: 409 for state and concurrency conflicts, 422 only for validation | 2 | REVIEW | REVIEW |
| [BE-029](laravel/BE-029.md) | Never service-locate outside service providers: no app(), resolve(), App::make or container calls | 2 | REVIEW | GUARDED |
| [BE-030](laravel/BE-030.md) | Add no pass-through layers: single-step CRUD and list queries stay in the controller | 2 | REVIEW | REVIEW |
| [BE-031](laravel/BE-031.md) | Add a service only for a domain rule used outside HTTP; make shared multi-step writes Actions | 2 | REVIEW | REVIEW |
| [BE-032](laravel/BE-032.md) | Add no repository or speculative layer classes (Repository, Manager, Handler, UseCase, Interactor) | 2 | REVIEW | GUARDED |
| [BE-033](laravel/BE-033.md) | Implement every Action as an invokable class in App\\Actions | 2 | REVIEW | FORCED |
| [BE-034](laravel/BE-034.md) | Keep raw SQL, the DB facade and transactions out of the HTTP layer | 2 | REVIEW | FORCED |
| [BE-035](laravel/BE-035.md) | Keep services plain classes with no interface and no base class | 2 | REVIEW | FORCED |
| [BE-036](laravel/BE-036.md) | Place each kind of class in the namespace the configured placement map assigns it | 2 | REVIEW | FORCED |
| [BE-037](laravel/BE-037.md) | Pass the Pest laravel preset: framework class conventions and no env() outside config | 2 | REVIEW | GUARDED |
| [BE-038](laravel/BE-038.md) | Promote and mark readonly every constructor parameter of controllers, services and Actions | 2 | REVIEW | FORCED |
| [BE-039](laravel/BE-039.md) | Keep controllers under the configured line count | 2 | REVIEW | FORCED |
| [BE-040](laravel/BE-040.md) | Keep HTTP, validation and response concerns out of models | 2 | REVIEW | FORCED |
| [BE-041](laravel/BE-041.md) | Declare casts in the casts() method, not the $casts property | 2 | REVIEW | FORCED |
| [BE-042](laravel/BE-042.md) | Name database columns in snake_case | 2 | REVIEW | FORCED |
| [BE-043](laravel/BE-043.md) | Cast every status, state, type and role column to a string-backed enum | 2 | REVIEW | GUARDED |
| [BE-044](laravel/BE-044.md) | Make every enum a native string-backed enum | 2 | REVIEW | FORCED |
| [BE-045](laravel/BE-045.md) | Name enum cases in the configured style with snake_case backing values | 2 | REVIEW | FORCED |
| [BE-046](laravel/BE-046.md) | Never compare enum-cast attributes to string literals; use the enum | 2 | REVIEW | GUARDED |
| [BE-047](laravel/BE-047.md) | Keep presentation data such as colors off enums; the API emits semantic state only | 2 | REVIEW | GUARDED |
| [BE-048](laravel/BE-048.md) | Emit enum values only; never add \*\_label display fields to Resources | 2 | REVIEW | GUARDED |
| [BE-049](laravel/BE-049.md) | Serialize models only through API Resources in the HTTP layer | 2 | REVIEW | FORCED |
| [BE-050](laravel/BE-050.md) | Define each wire shape once: one Resource per shape, summary Resources for nested relations | 2 | REVIEW | REVIEW |
| [BE-051](laravel/BE-051.md) | Decide single-record access in policies and list visibility in a scope that mirrors them | 2 | REVIEW | REVIEW |
| [BE-052](laravel/BE-052.md) | Generate sequential codes with a database sequence or retry on unique violation, never max + 1 | 2 | REVIEW | REVIEW |
| [BE-053](laravel/BE-053.md) | Enable Eloquent strict mode outside production | 2 | REVIEW | FORCED |
| [BE-054](laravel/BE-054.md) | Paginate every list (index) route | 2 | REVIEW | GUARDED |
| [BE-055](laravel/BE-055.md) | Sanitize and hard-cap per_page, falling back to the default on invalid input | 2 | REVIEW | GUARDED |
| [BE-056](laravel/BE-056.md) | Accept only declared filter and sort keys; reject unknown keys with 400 | 2 | REVIEW | GUARDED |
| [BE-057](laravel/BE-057.md) | Use one filter idiom per project for list queries | 2 | REVIEW | REVIEW |
| [BE-058](laravel/BE-058.md) | Set server-derived fields in prepareForValidation(), never from client input | 2 | REVIEW | REVIEW |
| [BE-059](laravel/BE-059.md) | Keep wire field names equal to storage column names | 2 | REVIEW | REVIEW |
| [BE-060](laravel/BE-060.md) | Keep FormRequest messages() keys matched to rules that exist | 2 | REVIEW | GUARDED |
| [BE-061](laravel/BE-061.md) | Run the server-owned-field strip middleware first in the resolved API middleware stack | 1 | REVIEW | FORCED |
| [BE-062](laravel/BE-062.md) | Apply the active-tenant middleware to every authenticated API route | 1 | REVIEW | FORCED |
| [BE-063](laravel/BE-063.md) | Wire tenancy into the user model only through the shipped traits; never redefine the tenant relation | 2 | REVIEW | FORCED |
| [BE-064](laravel/BE-064.md) | Migrate the tenancy schema: a tenants table with non-null feature flags and tenant columns on users | 2 | REVIEW | FORCED |
| [BE-065](laravel/BE-065.md) | Seed a valid tenancy state: an operator, the default tenant and no rows without a tenant | 2 | REVIEW | GUARDED |
| [BE-066](laravel/BE-066.md) | Build isolation-test fixtures from scratch; never depend on seeded tenants | 2 | REVIEW | GUARDED |
| [BE-067](laravel/BE-067.md) | Ship the tenant-isolation suites complete, with no todo, skipped or incomplete test | 1 | REVIEW | GUARDED |
| [BE-068](laravel/BE-068.md) | Scope list endpoints silently to the caller's tenant: foreign rows absent and totals tenant-only | 1 | REVIEW | GUARDED |
| [BE-069](laravel/BE-069.md) | Apply the sub-tenant scope in every listing over a sub-tenant model | 2 | REVIEW | GUARDED |
| [BE-070](laravel/BE-070.md) | Apply sub-tenant scoping only through the model-attached scope | 2 | REVIEW | GUARDED |
| [BE-071](laravel/BE-071.md) | Block a disabled tenant at login and on existing tokens with one shared predicate and message | 2 | REVIEW | GUARDED |
| [BE-072](laravel/BE-072.md) | Grant the platform bypass only to operators without a tenant, and honor it at every layer | 2 | REVIEW | GUARDED |
| [BE-073](laravel/BE-073.md) | Fail closed for a user without a resolvable tenant: no rows, no create and 403 on requests | 2 | REVIEW | GUARDED |
| [BE-074](laravel/BE-074.md) | Define the platform-bypass predicate once and call it from every tenancy layer | 2 | REVIEW | GUARDED |
| [BE-075](laravel/BE-075.md) | Resolve the tenant from the authenticated user, never from headers, hosts or request parameters | 1 | REVIEW | REVIEW |
| [BE-076](laravel/BE-076.md) | Let a tenant's host decide only pre-login branding and login affinity, never data scoping | 2 | REVIEW | REVIEW |
| [BE-077](laravel/BE-077.md) | Consume the tenancy mechanism from the vendored package, never from a copied or edited version | 2 | REVIEW | GUARDED |
| [BE-078](laravel/BE-078.md) | Gate tenant features with the feature middleware keyed to the feature enum | 2 | REVIEW | GUARDED |
| [BE-079](laravel/BE-079.md) | Never re-implement a tenant feature check inline in a controller | 2 | REVIEW | GUARDED |
| [BE-080](laravel/BE-080.md) | Test a 403 for every tenant-feature key used in the route table | 2 | REVIEW | GUARDED |
| [BE-081](laravel/BE-081.md) | Cache tenant data only through the tenant-aware helper that prefixes keys with the tenant id | 2 | REVIEW | GUARDED |
| [BE-082](laravel/BE-082.md) | Never send a push notification to a device token outside the notification's tenant | 2 | REVIEW | REVIEW |
| [BE-083](laravel/BE-083.md) | Route all file uploads through the declared upload requests | 2 | REVIEW | GUARDED |
| [BE-084](laravel/BE-084.md) | Queue every mailable and notification | 2 | REVIEW | GUARDED |
| [BE-085](laravel/BE-085.md) | Pass identifiers to queued classes, never the authenticated user, the request or closures | 2 | REVIEW | GUARDED |
| [BE-086](laravel/BE-086.md) | Declare tries or retryUntil, backoff and timeout on every job and queued listener | 2 | REVIEW | FORCED |
| [BE-087](laravel/BE-087.md) | Make jobs safe to retry: idempotent, guarded on current state, fast to fail on permanent errors | 2 | REVIEW | REVIEW |
| [BE-088](laravel/BE-088.md) | Schedule pruning of failed jobs whenever the application has queued classes | 2 | REVIEW | FORCED |
| [BE-089](laravel/BE-089.md) | Surface a failed job's owed result to the affected user or tenant | 2 | REVIEW | GUARDED |
| [BE-090](laravel/BE-090.md) | Log with a constant message and pass variable data in the context array | 2 | REVIEW | FORCED |
| [BE-091](laravel/BE-091.md) | Log ids and stable codes, never models, tenant rows or per-locale column dumps | 2 | REVIEW | GUARDED |
| [BE-092](laravel/BE-092.md) | Propagate one request id: adopt or generate it, bind it to the log context and echo it on responses | 2 | REVIEW | FORCED |
| [BE-093](laravel/BE-093.md) | Report errors to the error tracker only from the central exception funnel | 2 | REVIEW | GUARDED |
| [BE-094](laravel/BE-094.md) | Keep the liveness route unauthenticated, dependency-free and free of version detail | 2 | REVIEW | GUARDED |
| [BE-095](laravel/BE-095.md) | Poll for live surfaces; add server broadcasting packages only with a recorded decision | 2 | REVIEW | GUARDED |
| [BE-096](laravel/BE-096.md) | Record audit events only through the audit-trail mechanism declared in the stack table | 2 | REVIEW | REVIEW |
| [BE-097](laravel/BE-097.md) | Name regression tests after the invariant they protect | 2 | REVIEW | REVIEW |
| [BE-098](laravel/BE-098.md) | Write every inline PHPStan suppression as @phpstan-ignore with an identifier and a reason | 1 | FORCED | FORCED |
| [BE-099](laravel/BE-099.md) | Export the OpenAPI document with scramble:export --fail-on-unknown on every CI run | 1 | REVIEW | GUARDED |
| [BE-100](laravel/BE-100.md) | Strip server-owned fields from body, query and JSON input, nested keys included | 1 | REVIEW | GUARDED |
| [BE-101](laravel/BE-101.md) | Stamp the tenant on create from the acting user, else the pinned context; refuse neither | 1 | REVIEW | GUARDED |
| [BE-102](laravel/BE-102.md) | Scope background reads to the pinned tenant context and fail closed when nothing is pinned | 1 | REVIEW | GUARDED |
| [BE-103](laravel/BE-103.md) | Never resolve the authenticated user inside the tenant scope | 2 | REVIEW | GUARDED |
| [BE-104](laravel/BE-104.md) | Apply tenant feature gates to every tenant user, admins included; exempt only the platform bypass | 2 | REVIEW | GUARDED |
| [BE-105](laravel/BE-105.md) | Let the authenticated user's tenant take precedence over a pinned tenant context | 2 | REVIEW | GUARDED |
| [BE-106](laravel/BE-106.md) | Reference tenants with restrict-on-delete foreign keys and non-nullable business tenant columns | 2 | REVIEW | FORCED |
| [BE-107](laravel/BE-107.md) | Fail the test run on incomplete and risky tests | 1 | GUARDED | GUARDED |
| [SEC-001](laravel/SEC-001.md) | Call no insecure PHP functions such as eval, exec, md5, sha1, unserialize or rand | 1 | GUARDED | GUARDED |
| [SEC-002](laravel/SEC-002.md) | Map GET and HEAD routes only to index, show, web create or edit, or allowlisted read actions | 1 | GUARDED | GUARDED |
| [SEC-003](laravel/SEC-003.md) | Declare authorize() in every FormRequest and never return a constant true from it | 1 | GUARDED | GUARDED |
| [SEC-004](laravel/SEC-004.md) | Resolve every non-public API route to a policy ability that its model's policy defines | 1 | GUARDED | GUARDED |
| [SEC-005](laravel/SEC-005.md) | Require authentication on every non-public API route | 1 | GUARDED | GUARDED |
| [SEC-006](laravel/SEC-006.md) | Rate-limit every unauthenticated API route with a bounded limiter | 1 | GUARDED | GUARDED |
| [SEC-007](laravel/SEC-007.md) | Rate-limit every mutating authenticated API route with a bounded limiter | 2 | REVIEW | GUARDED |
| [SEC-008](laravel/SEC-008.md) | Cap attempts per minute on the login, password change and password reset routes | 2 | REVIEW | GUARDED |
| [SEC-009](laravel/SEC-009.md) | Return the access token at the documented response path from the token login route | 2 | REVIEW | FORCED |
| [SEC-010](laravel/SEC-010.md) | Revoke the current access token on logout | 1 | REVIEW | FORCED |
| [SEC-011](laravel/SEC-011.md) | Give access tokens a finite expiration at or below the configured bound | 1 | REVIEW | FORCED |
| [SEC-012](laravel/SEC-012.md) | Expose no exception message, class or trace in error responses when debug is off | 1 | GUARDED | GUARDED |
| [SEC-013](laravel/SEC-013.md) | Persist only validated input in write actions, never raw request input | 1 | GUARDED | GUARDED |
| [SEC-014](laravel/SEC-014.md) | Pair a key-only guarded model with the strip middleware, creating hook and validated writes | 1 | GUARDED | GUARDED |
| [SEC-015](laravel/SEC-015.md) | Apply the tenant scope to every model whose table has the tenant column, with no exceptions | 1 | REVIEW | FORCED |
| [SEC-016](laravel/SEC-016.md) | Give every table the tenant column unless it is a declared global table | 1 | REVIEW | FORCED |
| [SEC-017](laravel/SEC-017.md) | Scope every model with a sub-tenant column by the sub-tenant trait or a dated allowlist entry | 1 | REVIEW | FORCED |
| [SEC-018](laravel/SEC-018.md) | Cover every tenant-scoped model and tenant-aware job in the isolation suites | 1 | REVIEW | GUARDED |
| [SEC-019](laravel/SEC-019.md) | Validate foreign keys to tenant-scoped tables with the tenant-scoped exists rule | 1 | REVIEW | GUARDED |
| [SEC-020](laravel/SEC-020.md) | Pin the tenant or declare cross-tenant access with a reason in every background class | 1 | REVIEW | GUARDED |
| [SEC-021](laravel/SEC-021.md) | Answer cross-tenant direct access with 404, never 403 | 1 | REVIEW | GUARDED |
| [SEC-022](laravel/SEC-022.md) | Give every upload rule a size cap and type and extension allowlists without script formats | 2 | REVIEW | GUARDED |
| [SEC-023](laravel/SEC-023.md) | Enforce the morph map so polymorphic parent types come from an explicit allowlist | 2 | REVIEW | FORCED |
| [SEC-024](laravel/SEC-024.md) | Authorize file access by ownership of the file or its parent record, never by login alone | 2 | REVIEW | REVIEW |
| [SEC-025](laravel/SEC-025.md) | Store uploads under the validated extension, never a name derived from the sniffed type | 2 | REVIEW | GUARDED |
| [SEC-027](laravel/SEC-027.md) | Redact credentials and personal data in every log channel | 2 | REVIEW | GUARDED |
| [SEC-028](laravel/SEC-028.md) | Keep the error tracker from sending personal data by default | 2 | REVIEW | FORCED |
| [SEC-029](laravel/SEC-029.md) | Put readiness checks and infrastructure detail behind operator authorization | 2 | REVIEW | REVIEW |
| [SEC-030](laravel/SEC-030.md) | Make broadcast channels private and authorized, and tenant-scoped with the tenancy module | 2 | REVIEW | REVIEW |
| [SEC-069](laravel/SEC-069.md) | Throw when a record is created with an explicit foreign tenant id | 1 | REVIEW | GUARDED |
| [SEC-071](laravel/SEC-071.md) | Ship the mandated auth and authorization suites complete, with no todo, skipped or incomplete test | 2 | REVIEW | GUARDED |
| [I18N-001](laravel/I18N-001.md) | Take user-visible server messages from translation keys, never literal sentences | 1 | REVIEW | GUARDED |
| [I18N-002](laravel/I18N-002.md) | Implement HasLocalePreference on every notifiable model | 2 | REVIEW | FORCED |
| [I18N-003](laravel/I18N-003.md) | Set the locale before authentication, throttling and route-model binding on every API route | 1 | REVIEW | FORCED |
| [I18N-004](laravel/I18N-004.md) | Set the application locale only in the locale middleware and the locale-scoping helpers | 2 | REVIEW | GUARDED |
| [I18N-005](laravel/I18N-005.md) | Keep the backend's supported-locales config equal to the manifest's locales list | 2 | REVIEW | FORCED |
| [I18N-006](laravel/I18N-006.md) | Keep server lang files in parity across the configured locales | 1 | REVIEW | FORCED |
| [I18N-007](laravel/I18N-007.md) | Define every statically referenced server translation key in every configured locale | 1 | REVIEW | GUARDED |
| [I18N-008](laravel/I18N-008.md) | Translate the attribute name of every validated field in every configured locale | 2 | REVIEW | GUARDED |
| [I18N-009](laravel/I18N-009.md) | Leave no server locale plumbing behind while the i18n module is off | 1 | GUARDED | GUARDED |
| [I18N-011](laravel/I18N-011.md) | Store each model's multilingual content with one declared strategy, never a mix | 2 | REVIEW | REVIEW |
| [I18N-043](laravel/I18N-043.md) | Answer in the requested configured locale, falling back to the default for an unlisted one | 2 | REVIEW | GUARDED |
| [CI-001](laravel/CI-001.md) | Run format, analysis, tests with the coverage floor and baseline growth in the Laravel chain | 1 | REVIEW | GUARDED |
| [CI-017](laravel/CI-017.md) | Publish a backend-only repository's OpenAPI document as a versioned artifact after its export | 1 | REVIEW | GUARDED |
