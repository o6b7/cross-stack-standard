# Changelog

All notable changes to the Cross-Stack Standard are documented in this file.

The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/). Versions
follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html) as it applies to a standard: a
MAJOR release can newly fail an adopter's build. The full policy is in
[docs/maintainers/release.md](docs/maintainers/release.md#versioning-policy).

Every pull request that changes anything outside `docs/` and `test/` adds an entry under
`## [Unreleased]`, in one of the categories Added, Changed, Deprecated, Removed, Fixed or
Security. A release renames that section to the version and its date.

## [Unreleased]

### Added

- `/cross-stack-standard:adopt` installs the Laravel kit's gates into a Laravel app (ADR 0116), so
  the twenty rules they hold are enforced in an adopted project: the gate tests, the gate package
  under `.cross-stack/vendor/laravel/`, the PHPStan and Pint configuration, `tests/Pest.php`, the
  Composer scripts (`check`, `check:fast` and the rest), the PHPUnit settings and the two CI
  workflows. The plugin's new installer, `scripts/kit.mjs`, does the copying and merging:
  `plan` shows what would change, `apply` writes it, and `status` lists which gated rules have
  their gate in the project. It starts no package manager; `adopt` asks before it runs Composer
  for Pest, Larastan, Pint and the gate package. A new project starts at PHPStan level 8 with no
  baseline, and `adopt` fixes the Laravel skeleton's findings in code. An existing project
  (`--existing`) starts at level 6 with a baseline, gets `pint.json` without
  `declare_strict_types`, and has `rules.BE-004.minLevel` recorded in its manifest. A file, a
  Composer script or a PHPStan configuration the project already has is kept, and `adopt` asks
  about each difference. An app in a subdirectory and a project on Pest 4 with PHPUnit 12 are
  supported.
- `.cross-stack/kit-files.json`, the record of the kit files a project took, with the hash of
  each as installed. `/cross-stack-standard:upgrade` reads it: a kit file the project never
  edited is replaced by the new kit's, an edited one waits for a decision, and a file the kit no
  longer ships is removed when untouched. `phpstan.neon.dist`, `pint.json`, `tests/Pest.php` and
  the calling workflow are the project's own after adoption and are never replaced.
- The doctor's `stop-gate` check (PROC-022) warns when no declared track defines the script the
  Stop gate runs, since the gate then lets every turn end unchecked. `doctor` and `audit` also
  run `kit.mjs status`.
- The kit's `tests/Pest.php`, written when a project has none: it binds the project's `TestCase`
  to the Feature tests, which the feature gates need.
- An existing project's first allowlists come from its gates. With
  `CROSS_STACK_STANDARD_RECORD_FINDINGS=<file>` set, each Pest gate of the Laravel kit appends
  the findings no entry excuses to that file and fails as before. `kit.mjs allowlist` reads the
  file: alone it prints how many findings each rule has, and with `--rule`, `--owner`, `--expires`
  and `--write` it adds a dated entry for each finding of the rules it names, keeping the entries
  a file already has. It refuses an expiry beyond `allowlistMaxDays` and asks for a second look
  at API routes without authentication (SEC-005) before any is recorded. `adopt` uses both for a
  brownfield project.

- Model routing (ADR 0109): in a project with a manifest, a PreToolUse hook on the Agent tool
  gives a subagent call that names no model the project's default for its type, set in
  `hooks.preToolUse.agentModels`. The default runs Explore subagents on Haiku instead of the
  session's model, so an adopted project's searches change model after the upgrade; set
  `agentModels` to `{}` to keep Claude Code's defaults. A call that names its own model keeps it,
  forks are left alone, the hook makes no permission decision, and it fails open. In auto mode,
  which can deny a call whose input a hook changed, the hook leaves the call unchanged and asks
  Claude to name the model.
- The `cross-stack-standard:mechanic` agent, which runs on Haiku and applies a fully specified
  mechanical change, such as a rename mapping or a moved import path, then reports the files it
  changed and the matches it skipped.
- A "Route by cost" step in the core skill's working procedure, and a `model-routing.md`
  reference that sets out which model runs which work, when delegating pays, and when to escalate.
- Every decision record states whether its gates have shipped: a `gates:` field in its front
  matter (`shipped`, `partial`, `planned` or `none`), a Gates column in the decisions index, and,
  for the 71 records whose gates are planned or partial, a note opening the Confirmation section
  that its FORCED and GUARDED labels are targets. The new `npm run check:decisions`
  (`scripts/check-decisions.mjs`, also in CI) derives the value from the registry and fails when a
  record, its note or the index disagrees, so promoting a rule updates its record.
- `npm run check:skill-text` (`scripts/check-skill-text.mjs`, also in CI) fails when the skills,
  their references, the agents, the Markdown templates or the user guides name a release of the
  Standard in their prose. Pins in code spans, URLs, the version stamp and "since" statements stay
  allowed.
- An offline rule lookup: `node "${CLAUDE_PLUGIN_ROOT}/scripts/rules.mjs" show <ID>...` prints a
  rule's scope, label and target, gate, summary, adoption note, known evasions, configurable keys
  (and whether the manifest can set them yet) and decision record, from the new generated
  `data/rule-details.json`. The core skill points at it instead of the online rule index and says
  to use the default a rule's summary states while its key is not in the manifest schema.
  `data/rules.json` carries each Tier-1 rule's `invariant` number, which `audit` now groups by.
- Task evals under `evals/` for maintainers: six cases (a Laravel endpoint's authorization, an
  installed query library, a failing architecture test under time pressure, a validated web form,
  a right-to-left card and a mobile token store), each run with and without the plugin through
  `claude plugin eval`. `evals/run.sh` runs a copy of the plugin, so the cases never ship to
  users, and never runs in CI. The first round found that the plugin changed one outcome in six:
  with it, Claude used the installed spatie/laravel-query-builder, and without it, Claude wrote
  the filters by hand; in the other five cases both arms wrote correct code.
- The project tool's `check-next-floor` (SEC-045, ADR 0071) fails when a lockfile resolves `next`
  below the lowest patched 16.x release, or when a `package.json` declares a range that allows one.
  It reads `package-lock.json`, `npm-shrinkwrap.json`, `pnpm-lock.yaml`, `yarn.lock` (Yarn 1 and
  Berry) and a text `bun.lock`, and checks the `next` overrides and resolutions too. A prerelease,
  a release of an older line, an alias of another package, a source other than the registry, a
  binary `bun.lockb` and a missing lockfile fail as well. The floor lives in the new
  `schemas/security-floors.json`, copied to the plugin's `data/` and embedded in the tool; a
  freshness test fails when the version ledger, a template's `next` range or the new-project
  scaffold's pin disagrees with it. `audit` runs the check as evidence for SEC-045, which stays
  REVIEW until the web track's `check` chain runs it.
- The `laravel` harness host (`test/harness/laravel/`), for the Laravel track's Pest gates: a
  Laravel 13 JSON API in the state that adopting the Laravel kit leaves a project in, with Pest 5,
  Larastan, Pint and the kit's gate package, a committed `composer.lock` and a hard-linked
  `vendor/`. Every work directory gets the kit's configuration and tests from the plugin and an
  empty `.env`, without which Pest prints a warning that names every feature test; the host
  carries the manifest, the kit's Composer scripts and PHPUnit settings and the skeleton's and
  Sanctum's migrations, and its PHP files declare strict types. Pest runs only the test named
  after the gate id, in compact output at 200 columns, because Pest cuts a failing test's title
  at the terminal width, and writes a JUnit report; an exception inside the test is never a caught
  violation. CI's fixtures job installs the host, runs its test on probe fixtures and runs the
  kit's `check` and `check:fast` scripts in it.
- The Laravel gate package, `packages/laravel/` (Composer package
  `o6b7/cross-stack-standard-laravel`), which the plugin build vendors into the kit at
  `templates/laravel/vendor/laravel/`. Its `Manifest` and `Allowlist` classes read the project's
  manifest and a rule's dated allowlist for the Pest gates, and its PHPStan extension is where the
  Laravel PHPStan rules will register. `StrictTypes` reads every namespaced PHP file that Pint
  formats by default with PHP's tokenizer and reports each one that does not declare
  `strict_types=1` as PHP reads it, files of functions and misnamed classes included (BE-001).
  `LocalePlumbing` reports, while the `i18n` module is off, strings for a second locale under
  `lang/`, code in `app/`, `routes/` and `bootstrap/` that switches or negotiates the locale or
  localizes models, and per-locale columns, locale columns and translation tables in a schema the
  gate passes in (I18N-009). `Allowlist::problems()` turns a gate's findings into its verdict and
  fails on an entry that excuses nothing, so an allowlist only shrinks. CI's fixtures job runs the
  package's Pest tests, PHPStan at level max and Pint, and compares what the classes read with
  what the project tool reads from the same files. `adopt` does not install the package yet; the
  kit's Pest gates use it.
- The Laravel kit's templates in `templates/laravel/`: `phpstan.neon.dist` (Larastan and the gate
  package's extension at level 8 over `app`, `database`, `routes` and `tests`), `pint.json` (the
  `laravel` preset plus `declare_strict_types`), `tests/Unit/ArchTest.php` for the architecture
  gates, and two merges: `phpunit.merge.xml` (an incomplete or a risky test fails the run, and
  every `<env>` is forced) and `composer.merge.json` (the `lint`, `format`, `analyse`, `test`,
  `check` and `check:fast` scripts). The templates' README says where each one lands. `adopt`
  does not apply them yet.
- The Laravel kit's first gates, Pest tests that its templates carry and that `adopt` does not
  install yet: `tests/Unit/CrossStackStandard/StrictTypesTest.php` (BE-001), Pest's security
  preset over the application's Composer namespaces in `tests/Unit/ArchTest.php`, factories and
  seeders left out (SEC-001), `tests/Feature/CrossStackStandard/ErrorResponsesTest.php`, which
  raises a runtime and a query exception with debug off and fails on a response that is not a
  server error or that names the exception's message, class, file or trace (SEC-012), and
  `tests/Feature/CrossStackStandard/LocalePlumbingTest.php`, which migrates the test database and
  fails on a second locale's strings, code or schema while the `i18n` module is off (I18N-009).
  The PreToolUse hook protects the two new test directories (`gate-tests`). CI runs
  `test/scripts/plugin/laravel-gates.test.mjs`, which runs the tests on 44 variants: what each
  one catches and leaves out, its allowlist, and a case for each evasion the registry lists,
  which must still get through, so that the list stays true.
- Decision record 0111 (proposed): BE-001 reads strict types with PHP's tokenizer instead of
  Pest's `toUseStrictTypes()`, which misses files of functions and misnamed classes, accepts a
  declaration inside a string and lets a comment switch it off.
- The Laravel kit's route gates, Pest tests that `adopt` does not install yet:
  `tests/Feature/CrossStackStandard/SafeMethodsTest.php` (SEC-002), `AuthenticationTest.php`
  (SEC-005) and `RateLimitsTest.php` (SEC-006). Each reads the routes the app registers when the
  tests boot it, with each route's middleware resolved as the framework resolves it, groups and
  aliases expanded, and names each route by its method and its URI as `route:list` shows them, with
  the domain of a route that has one. SEC-002 fails a GET or HEAD route whose action the app defines
  and is not `index` or `show`, or on a web route `create` or `edit`, the forms of
  `Route::resource()`; it leaves out the fallback route. SEC-005 requires an authentication
  middleware on every API route that is not public by design, sends each such route a JSON request
  without credentials, which must get 401 before the action, and fails when the app registers no API
  route. SEC-006 requires a throttle whose limit is bounded for a request without credentials on
  every unauthenticated API route, resolves named limiters as the framework does, and fails on
  `Limit::none()`, on a decay under one second, which the framework never counts, and on a limiter
  that is not defined. The gate package gains `RouteEntry`, `SafeMethods`, `Authentication` and
  `RateLimits`, and `Manifest::ruleStrings()` for a rule's options. `laravel-gates.test.mjs` runs
  the three tests on 52 more variants. The Laravel fixture host serves `GET api/user` from a
  controller behind `auth:sanctum`, as an app that ran `install:api` and adopted the kit would, so a
  work directory with no fixture layers passes every kit gate.
- A `rules` block in the manifest for options of individual rules, each added with the gate that
  reads it. The first two are SEC-005's: `rules.SEC-005.publicRoutes`, the API routes that are
  public by design, such as login, each as its method and URI, and `rules.SEC-005.authMiddleware`,
  the project's own authentication middleware, which SEC-006 reads too. `check-standard-config`
  validates both, and the gate package refuses exactly the values it reports.
- Decision record 0112 (proposed): the route gates read Laravel's route table, a web route's GET may
  map to the create and edit forms of a resource, routes that are public by design are listed in the
  manifest instead of a dated allowlist, the framework's own public routes, redirects included, are
  recognised by their actions, and SEC-002, SEC-005 and SEC-006 are GUARDED. It amends 0042, 0043
  and 0050.
- The Laravel kit's policy-ability gate, a Pest test that `adopt` does not install yet:
  `tests/Feature/CrossStackStandard/PolicyAbilitiesTest.php` (SEC-004). On every API route that is
  not public by design it reads the abilities of the `can` middleware, `->can()` and `#[Authorize]`,
  of the action, closures included, and of the `authorize()` of a form request the action takes:
  calls of the Gate facade, `Gate::forUser()`, an injected Gate, `$this->authorize()` and a user's
  `can()`. Each ability must be named in the source and checked on a model; where the source states
  the model (a class, a typed parameter or property, a finder such as `Order::findOrFail()`, a
  route parameter bound by the action or `Route::model()`, or the authenticated user), the model's
  policy must define the ability's method. A model the source does not state, such as one a
  repository returns, passes. The gate package gains `PolicyAbilities` and `AbilityReader`, which
  parses PHP with nikic/php-parser 5, a new dependency of the package that a Laravel app with Pest
  already installs through PHPUnit. `laravel-gates.test.mjs` runs the test on 20 cases.
- Decision record 0113 (proposed): the policy-ability gate reads each route's source with a parser,
  checks the policy of every model the source states and lets a model it does not state pass. It
  amends 0043.
- The Laravel kit's first PHPStan rules, in the gate package's extension that the kit's
  `phpstan.neon.dist` includes (SEC-003): `NoBareAuthorizeTrueRule` fails a form request's
  `authorize()` whose every return is the constant `true` as PHPStan infers it or
  `Response::allow()`, and `MissingAuthorizeRule` fails a concrete form request that declares no
  `authorize()`, which the framework treats as authorized. Both report under
  `crossStack.noBareAuthorizeTrue`. The laravel fixture host gains a `phpstan` gate, run with its own
  temporary directory so that parallel runs do not share PHPStan's result cache.
- The Laravel kit's raw-input gate, a Pest test that `adopt` does not install yet:
  `tests/Feature/CrossStackStandard/ValidatedInputTest.php` (SEC-013). On every POST, PUT, PATCH and
  DELETE route whose action the app defines, it parses the action and the closures inside it and
  fails each raw read of request input: an input method such as `input()`, `all()`, `only()`,
  `get()` or `string()` on a typed request, on `request()` or on the Request facade,
  `request('name')`, a magic property and `$request['name']`. The gate package gains
  `ValidatedInput` and `RawInputReader`, and `PhpFunction`, the parsed source that the SEC-004 and
  SEC-013 readers share. `laravel-gates.test.mjs` runs the test on 12 cases.
- Decision record 0114 (proposed): SEC-003 is checked by PHPStan rules, and SEC-013 by a route-table
  test in place of the PHPStan rule that 0047 planned, which could not tell a write action from a
  read action under another name. It amends 0043 and 0047.
- The Laravel kit's gate for models that guard only their key, a Pest test that `adopt` does not
  install yet: `tests/Feature/CrossStackStandard/ServerOwnedFieldsTest.php` (SEC-014). When a
  concrete model under the app's PSR-4 directories guards only its key or nothing, it requires the
  columns the server owns in `rules.SEC-014.serverOwnedFields`, the SEC-013 test, a strip
  middleware on every write route that removes each of those fields from the body, the query string
  and a JSON body, and a creating hook that stamps each of them that the model's table has from the
  authenticated user. The kit ships the middleware (`StripServerOwnedFields`) and the hook (the
  `StampsServerOwnedFields` trait) as application templates, and the manifest schema gains
  `rules.SEC-014.serverOwnedFields` and `rules.SEC-014.stripMiddleware`. The gate package gains
  `ServerOwnedFields`, `RouteEntry::writeEndpoints()` and the manifest's string and map option
  readers. `laravel-gates.test.mjs` runs the test on 16 cases, and the laravel host's tests run the
  kit's whole `check` in the work directory of the rule's clean overlay, which adds the templates.
- Decision record 0115 (proposed): the SEC-014 test reads every model the app autoloads, without the
  tenancy module, and checks the package by what it does. It amends 0047.
- A `kit` field in a fixture's `fixture.json`: kit paths that the layer copies from its host's kit
  directory before its own files, for a template that adoption copies only into a project that
  needs it, such as the Laravel kit's SEC-014 middleware and trait.
- A `kit` field in a fixture host's `host.json`: kit files that the fixture runner copies into
  every work directory after the host's own, so fixture runs use the files the kit ships. The
  fingerprint of each result covers the whole kit directory the host copies from.
- The kit's CI workflows, `templates/ci/` (not installed by `adopt` yet): `quality.yml` runs the
  quality jobs on pull requests and pushes to the default branch, and `laravel.yml` is the reusable
  Laravel job, `laravel-quality`, with one step for each member of `composer check`: `format`,
  `analyse`, `standard` (in a pull request also `check-baselines phpstan --base` with the base
  commit) and `test`. Read-only token, no secrets, no persisted credentials, actions pinned to
  commits. The Laravel kit's `composer standard` also runs `check-standard-config` and
  `check-allowlists`.
- `check-workflows` in the project tool, with the `quality-audit` sub-check: it reads the GitHub
  Actions workflows with a dependency-free reader of the YAML workflows are written in (it refuses
  anchors, tags and merge keys instead of guessing) and requires the Laravel quality job to run
  `composer audit --locked` as a step of its own, with no `continue-on-error`, `if:`, custom shell,
  working directory or `COMPOSER` override, in a workflow every pull request reaches. The Laravel
  workflow gains that `audit` step, and the Laravel kit's `composer standard` runs the check.
- A `ci` gate for fixture hosts, `scripts/lib/fixtures/ci-gate.mjs`: it runs the step of a kit
  workflow named after the gate id with bash, as GitHub Actions does, in the work directory, and
  prints a verdict line naming the job and the step. The laravel host runs the Laravel workflow's
  steps through it.
- Three Laravel checks in the project tool, which the Laravel kit's new `composer standard` script
  runs inside `check` and `check:fast` (not installed by `adopt` yet):
  - `check-phpstan-config` reads PHPStan's effective parameters with `phpstan dump-parameters`, so
    a local `phpstan.neon` counts. Its `floor` sub-check (BE-004) fails a level below
    `rules.BE-004.minLevel`, an unanalysed `app`, `database`, `routes` or `tests`, an exclusion
    without a dated entry in `.cross-stack/allowlists/BE-004.json`, `reportUnmatchedIgnoredErrors`
    off, and an analyse script that passes a level, a configuration or paths. Its
    `ignore-comments` sub-check (BE-098) fails `reportIgnoresWithoutComments` off and each
    `@phpstan-ignore-line` or `@phpstan-ignore-next-line` in an analysed file.
  - `check-baselines phpstan` (BE-005) counts the error budget: the baseline's counts, the other
    `ignoreErrors` entries and the inline `@phpstan-ignore` lines. It fails a baseline entry
    without a count, and a budget that grew since `--base` or, without it, since the last commit.
    The kit's `composer baseline:update` regenerates the baseline and runs it.
  - `check-security-suites runner-flags` (BE-107) fails a PHPUnit configuration without
    `failOnIncomplete="true"` and `failOnRisky="true"`, a test script without
    `--fail-on-incomplete`, and a `--do-not-fail-on-incomplete` or `--do-not-fail-on-risky` flag in
    a Composer script or a GitHub Actions workflow.

  The manifest schema gains `rules.BE-004.minLevel` (6 to 10, default 8). Gate presence reads a
  kit's `composer.merge.json` as a check chain, and the laravel fixture host runs `script` gates
  with its PHP and `vendor/`.

- `.gitleaks.toml`, which the pre-commit hook and CI load: gitleaks' default rules, with one
  allowlist for the SHA-256 values in the generated template-hash manifests, which the generic
  API-key rule reads as keys when a template's name contains a word like auth. A value there that
  is not a SHA-256 is still reported.

### Changed

- The kit's Laravel workflow calls the project tool through `$GITHUB_WORKSPACE`, so an app in a
  subdirectory finds it at the repository root.
- Adopting an existing Laravel project, after a run on a public application of about 1,600 PHP
  files: the installer's Composer command carries `--minimal-changes`, so only the locked
  packages that must move do; it names the `allow-plugins` setting Pest's Composer plugin needs
  when the project lacks it; a project that keeps its own PHPStan configuration gets an empty
  `phpstan-baseline.neon` and is told to include it; `kit.mjs plan` prints no follow-up command
  when nothing changed; and `kit.mjs status` names each Composer script the project keeps in
  place of the kit's. The `adopt` skill sets out the brownfield steps in order.
- The skills, the rule lookup and the guides no longer say that `adopt` installs no gate: they say
  which gates a Laravel app gets, and that a Next.js or Expo app has none yet.

- Promoted: `BE-001` (FORCED), `SEC-001`, `SEC-012` and `I18N-009` (GUARDED). An existing
  project adopts them as follows. BE-001: a file that keeps loose typing gets a dated allowlist
  entry naming its path and leaves the list once it is converted; Pint's `declare_strict_types`
  fixer is switched on when the list is empty. SEC-001: factories and seeders are left out, and
  any other hit gets a dated entry naming its class or namespace. SEC-012: nothing, for Laravel's
  default handler; a renderer that copies exception messages into responses switches to generic
  details. I18N-009: remove leftover locale fragments or switch the `i18n` module on, and give a
  fragment kept on purpose a dated entry. A kit gate enforces its rule only in a project that has
  its test, and `adopt` does not install the Laravel kit yet, so the docs, the skills and the
  offline rule lookup now say so: the lookup prints such a gate as "shipped in the kit".
- Promoted: `SEC-002`, `SEC-005` and `SEC-006` (GUARDED). An existing project adopts them as
  follows. SEC-002: a GET route that changes state by design, such as a signed email-verification
  link, or a read-only action under another name gets a dated entry naming its method and URI; a web
  resource's create and edit forms pass. SEC-005: the framework's own public routes pass as
  installed, the project lists its public-by-design routes in `rules.SEC-005.publicRoutes`, and a
  route that should require authentication but does not yet gets a dated entry. SEC-006: the
  framework's own public routes are left out, and a route without a limit for now, such as a webhook
  that checks a signature, gets a dated entry.
- Promoted: `SEC-004` (GUARDED). An existing project lists its public-by-design routes in
  `rules.SEC-005.publicRoutes`, as for SEC-005, and gives each API route that no policy decides yet,
  such as one its own permission system checks, a dated entry naming its method and URI. SEC-004's
  title names API routes and the policy of the route's model, and its summary describes the shipped
  gate. A runtime ability and a `Gate::define()` ability are no longer evasions, since the gate
  fails both; a policy method that grants every caller, a model the source does not state, a
  package's action, an API route outside the api group and `api/`, and a route registered only
  outside the tests are listed instead.
- Promoted: `SEC-003` and `SEC-013` (GUARDED). SEC-003 also fails `Response::allow()` and a form
  request without `authorize()`, and lists an `authorize()` inherited from a package's form request
  as an evasion. A guest route's form request checks `$this->user() === null`, and one that grants
  every caller by design goes into the shrink-only PHPStan baseline. SEC-013's
  gate is now a Pest test (`[SEC-013] write routes read only validated input`) instead of a PHPStan
  rule, and an existing write route that still reads raw input gets a dated entry in
  `.cross-stack/allowlists/SEC-013.json` instead of a baseline entry. Its evasions are rewritten for
  the shipped gate: raw input read in a helper, a service or a job, headers, cookies and files, a
  property read by a computed name, a request in an untyped variable or from the container, and
  routes that the tests do not register.
- Promoted: `SEC-014` (GUARDED). Its test no longer reads a configured base model, so the
  `rules.SEC-014.baseModel` option it named is gone, and it no longer waits for the tenancy module;
  SEC-069 keeps the refusal of a foreign tenant id. Its evasions are rewritten for the shipped gate:
  a model outside the PSR-4 directories, `Model::unguarded()` while a request is handled, a model
  whose table the test database lacks, a nested server-owned field, and routes that the tests do not
  register. An existing project names its server-owned columns, or gives a route or a model a dated
  entry in `.cross-stack/allowlists/SEC-014.json`.
- Promoted: `CI-008` (GUARDED), on `check-workflows quality-audit` in the Laravel kit's
  `composer standard`; the web and mobile quality jobs join the check when their kits ship
  workflows.
- Promoted: `PROC-014` (FORCED), `BE-002`, `BE-003` and `PROC-001` (GUARDED), on the Laravel
  workflow's `format` and `analyse` steps and the Laravel kit's `composer standard`. BE-002, BE-003
  and PROC-001 now target GUARDED instead of FORCED: whether each Pint rule beyond the preset is
  justified is a review question, and `pint.json` can leave files out; an existing broad
  `ignoreErrors` pattern can hide a PHPStan error; and the manifest search stops four levels down
  and skips dependency, build and dot directories. `check-standard-config` now fails when that
  search stops early instead of passing what it did not see.
- Promoted: `BE-098` (FORCED), `BE-004`, `BE-005` and `BE-107` (GUARDED). An existing project
  starts at level 6 with its errors in a counted baseline (`rules.BE-004.minLevel` 6), gives each
  PHPStan exclusion it keeps a dated entry in `.cross-stack/allowlists/BE-004.json`, rewrites each
  `@phpstan-ignore-line` and `@phpstan-ignore-next-line` as `@phpstan-ignore <identifier>
(<reason>)`, and fixes or marks the tests that were incomplete or risky. BE-005 lists a third
  evasion: an `ignoreErrors` entry in a file included from outside the app, or through a
  `%parameter%` path, is not counted.
- SEC-005 (authentication on API routes) now targets GUARDED instead of FORCED: no route-table test
  sees a route registered only outside the tests or an API route outside both the api group and
  `api/`, and its 401 check sends one request. Its summary and adoption note describe the gate that
  shipped and no longer promise a shipped list of public routes. SEC-006 reads
  `rules.SEC-005.authMiddleware` instead of the public-route list, so public-by-design routes must
  be throttled, and lists five more evasions. SEC-002 lists two more and accepts the create and edit
  forms of a web resource, which its title now names.
- Tier 1 asks less of a small project (ADR 0110). PROC-005 (the stack table in the manifest) and
  PROC-009 (a decision record for each new runtime dependency) move to Tier 2, which already adds
  the decision log they write to. PROC-002 (a recorded reason for staying at Tier 1 while two tier
  triggers hold) stays in Tier 1 but is off by default, and `adopt` no longer asks for that
  reason. Tier 1 now has 115 rules with a gate target instead of 117.
- SEC-003 (no constant-true FormRequest `authorize()`) now targets GUARDED instead of FORCED: a
  helper that always returns true passes its PHPStan rule, and the policy-ability test (SEC-004)
  is the backstop. Both evasions are listed.
- SEC-001 (no insecure PHP functions) says how to hash something that protects nothing, such as a
  cache key or an ETag: `hash()` with a named algorithm, without an allowlist entry. Its adoption
  note names the allowlist file and no longer says the preset flags `echo`, which it does not.
  SEC-002's adoption note names its allowlist file and what an entry matches.
- The portable skill's rule reference is split into pages an agent can read whole: the rule index
  keeps the counts and the Tier-1 invariants, each track has an index with one row per rule, and
  each rule has its own page at `references/rules/<track>/<ID>.md` with its summary, gate,
  adoption note and known evasions. The skill tells agents to look rules up there one at a time.
  Before, it pointed them at track pages of 49 to 161 KB; now no page is over 25,000 bytes, and
  `build-agent-skill` fails the build on a page over that cap.
- The hooks run a project's own tools only in an adopted project, one with
  `.cross-stack/standard.json`: PostToolUse no longer formats and lints in a repository that never
  adopted the Standard, as the Stop gate already did. A manifest that cannot be parsed still
  counts, so a broken file cannot switch the gates off. At startup in an adopted project,
  SessionStart tells the user in one notice which tools the hooks run (ADR 0020).
- The caveman plan-mode reminder comes only when a copy of caveman is installed and enabled, so a
  session without caveman no longer gets a reminder about it (ADR 0106).
- PostToolUse lint feedback covers what the edit touched. Only errors on the lines the edit wrote,
  and parse errors anywhere, exit 2; errors elsewhere in the file and warnings reach Claude as one
  line that does not block, after the report or, alone, as `additionalContext` with exit 0. An
  old error elsewhere in a file no longer holds up every edit to it, and a warning never exits 2
  (PROC-030, ADR 0020). A `Write` still counts every line. The fixture harness counts a
  PostToolUse run with only `additionalContext` as clean.
- The skills and their references state status without a release number. About thirty "In 0.1.0
  ..." statements, which the agent would have read as current after 0.2.0, now say "today" or
  "until its gate ships", and the core skill names what runs today, the companion prompts included.

- The README opens with what is enforced today: six rules, all gated by the plugin's own Claude
  Code hooks, and no gate yet for application code. The marketplace description, the plugin
  README, the comparison page and the FAQ say the same, the comparison gains a row and a section
  on Laravel Boost, the Next.js agent docs and Expo's agent skills, and the roadmap adds an
  adoption item to the 1.0 release gate. Status statements in the README and the guides no longer
  name a release number, so they stay accurate after each release.

### Fixed

- The kit's PHPStan rule for SEC-003 runs on PHPStan 2.1; it called a method that only 2.2 has,
  and stopped the analysis of a project that holds the older release.
- `check-baselines phpstan` starts the error budget at the commit that adds the manifest. It
  compared an adopting project's first baseline with the errors of the commit before adoption,
  and so reported growth in the commit that adopts.
- The PHPStan checks read the parameters of a configuration whose baseline has a message with an
  escaped `<` or `>`; the dump was rejected as invalid JSON.
- The fixture runner deletes a gate's JUnit report before the gate runs, so a report the host or
  a fixture layer left in the work directory can no longer stand in for a gate that stopped
  before writing its own.
- When the PostToolUse budget runs out after the formatter, before the linter starts, the notice
  now says so; it said the linter was running and had been stopped.
- A hook whose stdin never closes answers after 3 s instead of 10 s. The wait matched the 10 s
  platform timeout, so a stalled PreToolUse run was stopped by the platform, which lets the tool
  call through, before it could ask (ADR 0019).
- A `hooks.preToolUse.protectCommands` pattern with nested repetition, such as `(a+)+`, could run
  for seconds on a crafted command and hold every shell command until the watchdog. Each project
  pattern now has a 250 ms limit; past it, the hook asks and names the pattern (ADR 0021).
- The PreToolUse hook no longer asks about commands that only name a gate. It read the command
  patterns against the raw text, so `grep -rn -- --no-verify docs`, a commit message that
  mentions `core.hooksPath`, `git config --get core.hooksPath`, `git sparse-checkout list`,
  `echo "$CLAUDE_PLUGIN_DATA"` and `cat` of the plugin's `fingerprint.mjs` all asked. The
  patterns now skip read-only segments and text words (messages, search patterns, read-only
  `git config` keys, `gh` titles and bodies) and still read every substitution those commands
  run; a substitution in an unquoted here-document is now read as a command too, by the path checks
  as well. `git-hooks-path` no longer matches a branch name such as `feat/hookspath-docs`. A
  corpus of 178 everyday commands in `test/hooks/fixtures/benign/` must stay silent, and 16 new
  ask cases cover the ways to hide a gate change behind a skipped word (ADR 0021).
- The Stop gate no longer blocks every turn on a tree that was already failing. After it has blocked
  a stop on a state, a later turn that changed nothing ends with a one-line notice instead; a turn
  that changed files runs the gate and blocks as before. The block message now asks Claude to fix
  what the turn broke and to report, not work around, a failure in code the turn did not touch
  (PROC-022, ADR 0020).
- The skills no longer contradict themselves or the data. The Laravel reference marks the parts
  of its patterns that rest on rules off by default (BE-015, BE-016, BE-041, BE-056, BE-089,
  SEC-007), and the working procedure no longer makes the off-by-default PROC-020 a step of every
  change. The CLAUDE.md block and the skill agree on when to run the full `check` besides
  `check:fast`. The tiers and security references name the GUARDED rules they list instead of
  calling every rule REVIEW, `audit` labels the 58 rules without a planned gate "REVIEW (by
  design)", `doctor` and `new-project` state the GUARDED hook rules as `adopt` does, and the
  adoption reference no longer says `adopt` denies edits to allowlists: the team settings deny only
  baselines, and the PreToolUse hook and CODEOWNERS protect allowlists.
- Six decision records whose rules have no gate of their own (0011, 0012, 0013, 0017, 0037 and 0072) no longer describe checks that have not shipped as running, and ADR 0001's Confirmation
  matches `check-registry`: a missing decision record fails every rule, not only a gated one.
- The README, FAQ and release guide state the measured always-on context cost again: about 1,480
  tokens in `claude plugin details` on Claude Code 2.1.296, with the `playwright` skill and the
  `mechanic` agent counted. The README's component table counts seven skills.
- In a project without a manifest, a user-scope install no longer denies the user's own Figma,
  browser, caveman and impeccable plugins: the consent and pin checks apply only where a manifest
  records consent, while the browser and Figma asks (SEC-074, SEC-075) apply in every project. An
  unreadable manifest still denies.
- The PreToolUse protection no longer asks about ordinary commands that only mention a file
  command's name, such as `curl -X PATCH …`, `npm version patch`, `git push origin fix/patch` or
  `grep -n rm package.json`, and their PowerShell forms. When a command starts with a search,
  listing or download program, a version bump or a git subcommand that runs nothing, its later
  words are read as arguments; wrappers such as `sudo` and output piped into a shell are still
  read in full.
- The PreToolUse protection now asks before a download overwrites a protected file: the output
  file of `curl` (`-o`, `-O` with `--output-dir`, `-D` and the other file options), `wget`
  (`-O`, and `-N` or `-c` without it), HTTPie (`-o`) and PowerShell's `Invoke-WebRequest` and
  `Invoke-RestMethod` (`-OutFile`). It also asks before `rg --pre` runs a deleting or writing
  program over protected files. 0.1.0 let all of these through.
- PreToolUse input that cannot be read now asks instead of letting the call through unchecked.
- The Stop gate no longer blocks again and again when it cannot fingerprint the project, for
  example a project outside Git with more than 5,000 directories: after one block it lets the
  stop through with a notice.
- The adopt, audit and upgrade skills name the six GUARDED hook rules instead of saying every
  rule is REVIEW.
- The kit's example manifest passes `check-standard-config`: its `version` now matches its schema
  URL, and `stamp-version` keeps the two in step. It also lists the `decision`, `browserHosts` and
  `agentModels` hook settings at their defaults.

### Security

- The repository's own Markdown lint moves from markdownlint-cli2 0.23.3 to 0.24.1, which clears
  the high-severity markdown-it advisories (GHSA-r7fv-28h4-cvq7, GHSA-vfgh-jcmw-g37q,
  GHSA-gfr2-rv44-r23c) and the moderate smol-toml one (GHSA-r4xh-jqrq-34v2); fast-uri moves to
  3.1.9 for two moderate advisories. One low KaTeX advisory remains, reported through four
  packages: it needs KaTeX 0.18.2, which no markdownlint release depends on yet. 0.24.2 was two
  days old, inside the three-day cooldown the repository applies to updates (ADR 0033).
  Repository tooling only: nothing ships in the plugin.
- The `new-project` skill scaffolds the Next.js app with create-next-app 16.4.6 instead of 16.3.8.
  Next.js 16.3.8 is affected by two critical unauthenticated remote code execution advisories
  (GHSA-673q-mjm6-r5xr, GHSA-2464-fhr4-w9xw) and a high-severity denial of service
  (GHSA-p3m5-59mp-jv5r), fixed in 16.4.1, and by seven moderate advisories fixed in 16.4.5. A web
  app scaffolded with 0.1.0 should upgrade `next` and `eslint-config-next` to 16.4.5 or later.
  create-next-app 16.4 no longer writes a `CLAUDE.md`; adoption creates one that imports
  `AGENTS.md`.
- The README and the upgrading guide name `v0.2.0` as the release to pin, and tell teams not to
  pin `v0.1.0`, whose scaffold installs the affected Next.js release.

## [0.1.0] - 2026-10-13

### Added

- A provider-neutral Agent Skill at `skills/cross-stack-standard/` for Gemini CLI, Codex and other hosts
  that support Agent Skills, with bundled rule references synchronized from `docs/rules/`.
- A build and check command for the portable skill's generated rule references.
- Companion plugins (ADR 0106, 0108): the marketplace pins caveman, impeccable, Figma MCP,
  Playwright MCP and Chrome DevTools MCP to full commits. `adopt` offers them in one question and
  installs only the ones the user approves; Playwright MCP is recommended for routine local checks
  and Chrome DevTools MCP is optional for advanced diagnostics. `doctor` reports missing, duplicate
  and hand-copied copies. caveman loads four skills and no hooks, impeccable its skill and agents
  without hooks, Playwright MCP runs with an isolated profile and page-provided WebMCP disabled, and
  Chrome DevTools MCP runs with its privacy flags.
- A UserPromptSubmit hook that pauses caveman in plan mode.
- Companion consent, status and safety: one yes or no per companion in adopt, recorded under
  `companions` in the manifest; `scripts/companions.mjs` (`describe`, `status`, `plan`, `record`,
  `health`, `log`); startup and per-call status and health checks (SessionStart, PostToolUse and a
  new PostToolUseFailure hook); fallback messages; a structured companion log; and PreToolUse gates
  that refuse a declined companion, ask before either browser MCP leaves development hosts or
  runs unsafe code (SEC-074, GUARDED) and before Figma writes (SEC-075, GUARDED). New manifest key
  `hooks.preToolUse.browserHosts`.
- Companion gates fail closed: only an explicit `true` consent permits a companion's MCP tools,
  skills (the Skill tool, now gated) and shell installs or enables; both browser MCP servers check
  the session's current page on every action; hand-copied companion skills and agents count as
  duplicates.
- Repository CI: a single required `ci-ok` check over lint, tests (Node 24 and the Node 22.13
  floor), registry and generated-file checks, strict plugin validation with a pinned Claude Code
  CLI, integrity checks (brand guard, narrative lint, gitleaks, changelog entry, Conventional
  Commits pull request titles) and the fail-then-pass fixture matrix.
- A `dev` watch workflow for link checking, `verified-versions.md` staleness issues and
  upstream canaries, and a tag-triggered release workflow that verifies the tag is on `main`
  before publishing release notes from this changelog.
- Repository tooling: pinned, checksum-verified tool installer (`scripts/install-tool.mjs`),
  release-notes extraction, changelog and repository-integrity checks, lefthook hooks,
  commitlint, ESLint, Prettier and markdownlint configuration, LF line endings on every OS
  (`.gitattributes`) and `npm run check` for every offline check.
- The rule registry (`registry/rules.json`) and its JSON Schema, `check-registry` (schema,
  unique gates, gate presence for every gate kind, fixture results, rule-ID citations and
  decision records) and the generated rule documentation under `docs/rules/`.
- The fail-then-pass fixture runner (`scripts/run-fixtures.mjs`) with the `repo` and `node`
  harness hosts, the `fixture.json` schema and a machine-readable `fixture-report.json`.
- The plugin and marketplace skeleton, the project manifest and allowlist schemas, the
  protected-paths data file, the dependency-free project tool `cross-stack.mjs`
  (`check-standard-config`, `check-allowlists`) and `build-plugin-data`, which generates the
  plugin's runtime data and template hashes.
- Versioning tooling: `VERSION` as the single source, `stamp-version`, `check-version-drift` and
  `check-identity`.
- A keyed brand-leak guard with a hashed denylist, a narrative lint for internal working
  notation, a denylist-shrink check and a local pull-request checker for maintainers.
- Maintainer documentation for the versioning policy, the release flow, the branch model and
  branch protection.
- Brand guard coverage: commit messages (including `#` lines), author, committer and tagger
  identities, every file version a push would publish, text behind escapes, markup, hyphenated
  line breaks, data URIs and PDF strings, and invisible or look-alike characters. Errors never
  quote scanned text, and `scripts/sanitize-output.mjs` removes local paths from command output
  before it is posted.
- Fixture runner evidence rules: ids inside file paths do not count, a violation's id must be
  absent from the clean run, `expect.idPattern` must name the gate id, test-runner hosts are
  judged from their JUnit report, and every result carries an inputs fingerprint so
  `check-registry` rejects stale or partial reports.
- `check-changelog` recognises release, hotfix and back-merge pull requests, and
  `build-plugin-data` refuses to rewrite the template hashes of a released version.
- The project manifest's `allowlistMaxDays` setting (default 365) caps how far ahead an
  allowlist entry may expire, and the schema declares the `stack` keys.
- The plugin folder carries a copy of `LICENSE`, generated and drift-checked by
  `build-plugin-data`, so every installed copy includes the licence; kit template files carry
  an `SPDX-License-Identifier: MIT` and copyright line in their header (`check-identity`).
- The portable Agent Skill carries a generated, drift-checked copy of `LICENSE` so standalone
  skill installs retain the license notice.
- A committed `.claude/settings.json` that denies Claude Code sessions in this repository the
  usual forms of pushing `main`, force pushes, tag pushes, GitHub Releases and package
  publishing, and always asks before remote branch deletion and pull-request merges.
- The rule registry's `client` track for rules that apply to both JavaScript client tracks (web
  and mobile) and never to Laravel; gate presence requires an ESLint or dependency-cruiser gate
  of a multi-track rule in every track that ships such a configuration, and finds a vendored
  gate package's own command (`templates/<track>/vendor/<name>/bin/<name>.mjs --list-checks`).
- `check-registry --release`: default-on rules must be available by `VERSION`; pre-1.0 releases
  may promote REVIEW rules with release notes, and releases from 1.0 require target levels.
- Registry rules list planned manifest keys (under `trackRoots`, `stack`, `decisions`, `rules` or
  `modules`) while they are REVIEW; `check-registry` requires the keys of a FORCED or GUARDED rule
  to be declared in the manifest schema and a key for every rule that speaks of a configured
  value, and the generated rule pages mark planned keys.
- The `hook` harness host: hook-gated rules run the plugin's real hook entry point through
  `hooks/hooks.json` with a fixture's hook input, and a PreToolUse `ask` or `deny`, or a Stop or
  PostToolUse exit 2, counts as the violation. The four hook rules PROC-013, PROC-022, PROC-026
  and PROC-030 are GUARDED, with clean and violation fixtures in the matrix.
- Fixtures for PROC-001 and PROC-014 on the `node` host. Both stay REVIEW until a shipped track
  `check` chain runs the project tool.

### Changed

- The Next.js scaffold uses create-next-app 16.3.8, which includes the September 30 security fixes.
- Root checks exclude the separate local `web/` application from the plugin release tree.
- The `design` and `browser-check` modules now switch on the rules for the impeccable and either
  browser companion. Playwright MCP is the routine browser tool; Chrome DevTools MCP is retained for
  advanced diagnostics ([ADR 0108](docs/decisions/0108-playwright-mcp-for-browser-checks.md)); the
  `templates/claude/mcp.browser-check.json` template is removed, and ADR 0034 and 0035 are
  superseded by ADR 0106.
- `check-standard-config` also fails when the manifest does not cover a detected stack: every
  Laravel, web or mobile manifest in the project needs its track in `tracks` and its directory
  named under `trackRoots`. `check-standard-config schema` runs the schema and coverage part
  alone, and `list-checks` lists it as `check-standard-config:schema`.

- Registry rule titles are imperative and at most 100 characters, every rule carries an adoption
  line that starts with Nothing needed, Fix first, Baseline, Allowlist or Opt-in, and the
  generated rule pages print profiles as n/a outside the web track.

### Fixed

- Release validation now follows the documented 0.x policy: default-on REVIEW guidance can ship
  before its gate, while the 1.0 release check requires default-on rules to reach their targets.
- The release identity check supports the plugin and portable skill shipping before the first
  gate packages; it still requires valid identity and license files for every package that exists.
- The 1.0 roadmap count now distinguishes 314 rules targeted by 1.0 from seven rules planned after
  1.0.

[Unreleased]: https://github.com/o6b7/cross-stack-standard/compare/v0.1.0...dev
[0.1.0]: https://github.com/o6b7/cross-stack-standard/releases/tag/v0.1.0
