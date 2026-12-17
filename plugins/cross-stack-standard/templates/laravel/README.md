# Laravel templates

The Laravel files of the Cross-Stack Standard kit: the configuration, scripts and tests that
`/cross-stack-standard:adopt` copies or merges into a Laravel app, and the Laravel gate package.
The plugin's kit installer (`scripts/kit.mjs`) applies them, for `adopt` and for
`/cross-stack-standard:upgrade`, in three ways
([ADR 0116](../../../../docs/decisions/0116-kit-installer-and-install-record.md)). A file the kit
**owns** is copied and recorded with its hash in `.cross-stack/kit-files.json`; a newer kit
replaces it while the project has not edited it, and an edited one waits for the user's decision.
A **seed** is written when the project has no such file and is the project's own from then on. A
**merge** adds the kit's entries to the project's own file. The installer starts no package
manager: the skill installs the packages the files need, after the user agrees. The Standard's
Laravel fixture host is a project in the adopted state: every work directory the fixture runner
builds from it gets the copied files below from this directory, and the host carries the merges
and installs the gate package. This README itself is not copied.

| Template                                          | Lands in the project as                                                | How it is applied                                                                                          |
| ------------------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `tests/Unit/ArchTest.php`                         | `tests/Unit/ArchTest.php`                                              | owned                                                                                                      |
| `tests/Unit/CrossStackStandard/`                  | `tests/Unit/CrossStackStandard/`                                       | owned                                                                                                      |
| `tests/Feature/CrossStackStandard/`               | `tests/Feature/CrossStackStandard/`                                    | owned                                                                                                      |
| `tests/Pest.php`                                  | `tests/Pest.php`                                                       | seed                                                                                                       |
| `phpstan.neon.dist`                               | `phpstan.neon.dist`                                                    | seed, when the app has no PHPStan configuration; an existing project gets level 6 and an included baseline |
| `pint.json`                                       | `pint.json`                                                            | seed; an existing project gets it without `declare_strict_types`                                           |
| `app/Http/Middleware/StripServerOwnedFields.php`  | `app/Http/Middleware/StripServerOwnedFields.php`                       | seed, only on request (`--app-templates`), for a project with a model that guards only its key             |
| `app/Models/Concerns/StampsServerOwnedFields.php` | `app/Models/Concerns/StampsServerOwnedFields.php`                      | seed, only on request (`--app-templates`), for a project with a model that guards only its key             |
| `phpunit.merge.xml`                               | the root `<phpunit>` element and the `<env>` elements of `phpunit.xml` | merge                                                                                                      |
| `composer.merge.json`                             | `scripts` and `scripts-descriptions` in `composer.json`                | merge; a script the project defines differently is kept until the user decides                             |
| `vendor/laravel/`                                 | `.cross-stack/vendor/laravel/`                                         | owned; `composer.json` gets a `path` repository for it and requires it at the kit's version                |

## `tests/Unit/ArchTest.php`

The Standard's architecture tests
([ADR 0036](../../../../docs/decisions/0036-pest-replaces-phpunit-runner.md)). Each test is named
after the gate it is: the rule ID in brackets, then what the rule requires, exactly as the rule
registry records the gate id. The registry check finds a gate by that name, so renaming a test
turns its rule's gate off. An `arch()` failure prints the application file that breaks the rule,
so the architecture gates share this file. It holds SEC-001: Pest's security preset over the
application's namespaces, factories and seeders left out, and the entries of the rule's allowlist
passed to the preset's `ignoring()`.

## `tests/Unit/CrossStackStandard/` and `tests/Feature/CrossStackStandard/`

The Standard's other Pest gates, one `test()` to a file: a failing `test()` prints its own file
around the failing line, where a neighbouring test's name would print another rule ID. A test
under `tests/Unit/` runs without booting the app; one under `tests/Feature/` runs in the app,
booted with `phpunit.xml`'s testing environment. Every test but SEC-012's reads the manifest and
the rule's allowlist through the gate package and fails on an entry that excuses nothing, so the
allowlist only shrinks; the SEC-012 test takes no entries. The route tests (SEC-002, SEC-004,
SEC-005, SEC-006, SEC-013 and SEC-014) read the routes the app registers when the tests boot it, with each route's middleware
resolved as the framework resolves it, and hand them to the gate package as `RouteEntry` values
([ADR 0112](../../../../docs/decisions/0112-route-gates.md)). The PreToolUse hook protects both
directories (`gate-tests`).

| File                                                         | Rule     | What it checks                                                                                                           |
| ------------------------------------------------------------ | -------- | ------------------------------------------------------------------------------------------------------------------------ |
| `tests/Unit/CrossStackStandard/StrictTypesTest.php`          | BE-001   | every namespaced PHP file that Pint formats declares `strict_types=1`                                                    |
| `tests/Feature/CrossStackStandard/SafeMethodsTest.php`       | SEC-002  | every GET and HEAD route whose action the app defines maps to `index` or `show`, or on a web route to `create` or `edit` |
| `tests/Feature/CrossStackStandard/PolicyAbilitiesTest.php`   | SEC-004  | every non-public API route checks a policy ability that the policy of each model it names defines                        |
| `tests/Feature/CrossStackStandard/AuthenticationTest.php`    | SEC-005  | every API route that is not public by design authenticates, and a request without credentials gets 401                   |
| `tests/Feature/CrossStackStandard/RateLimitsTest.php`        | SEC-006  | every unauthenticated API route has a throttle whose limit is bounded                                                    |
| `tests/Feature/CrossStackStandard/ValidatedInputTest.php`    | SEC-013  | the action of every POST, PUT, PATCH and DELETE route reads input only with `validated()` or `safe()`                    |
| `tests/Feature/CrossStackStandard/ServerOwnedFieldsTest.php` | SEC-014  | when a model guards only its key, every write route strips the server-owned fields and creating the model stamps them    |
| `tests/Feature/CrossStackStandard/ErrorResponsesTest.php`    | SEC-012  | with debug off, a server error names no exception message, class, file or trace                                          |
| `tests/Feature/CrossStackStandard/LocalePlumbingTest.php`    | I18N-009 | with the `i18n` module off, no strings, code or schema for a second locale                                               |

## `app/Http/Middleware/StripServerOwnedFields.php` and `app/Models/Concerns/StampsServerOwnedFields.php`

The rest of the package that a model which guards only its key needs
([ADR 0115](../../../../docs/decisions/0115-key-only-guarded-models.md)). The middleware removes the
fields named as its parameters from a request's body, query string and JSON body;
`bootstrap/app.php` prepends it to the api group with the columns of
`rules.SEC-014.serverOwnedFields`. The trait stamps each column that a model's
`serverOwnedFields()` names, and that its table has, from the authenticated user when the model is
created, and keeps a value the code set. Unlike the tests, they are application code: `adopt` copies
them only into a project with such a model, the project may change or replace them, and `upgrade`
leaves them alone. The SEC-014 test checks what they do, not their names. In the Standard's repository,
SEC-014's clean overlay adds both to its work directories, as `adopt` will (`kit` in its
`fixture.json`), and the laravel host's tests run the kit's whole `check` there.

## `phpstan.neon.dist`

Larastan and the gate package's PHPStan extension at level 8 over `app`, `database`, `routes` and
`tests` ([ADR 0038](../../../../docs/decisions/0038-larastan-levels-shrink-only-baseline.md)).
`config/` is left out: on the Laravel 13 skeleton with the API scaffolding it reports two errors
from level 7 up. An existing project starts at level 6 instead, with its current errors in a
committed `phpstan-baseline.neon` that the file includes, and `rules.BE-004.minLevel` in the
manifest records that floor. A project that already has a PHPStan configuration keeps it and adds
the two includes. The level never goes down, and
`reportUnmatchedIgnoredErrors` and `reportIgnoresWithoutComments` stay on.
`check-phpstan-config` holds this: it reads the effective parameters with
`phpstan dump-parameters`, so a local `phpstan.neon` counts too, and fails a level below
`rules.BE-004.minLevel`, one of the four directories left out, an exclusion without a dated entry
in `.cross-stack/allowlists/BE-004.json` (BE-004), either setting turned off, and a
`@phpstan-ignore-line` or `@phpstan-ignore-next-line` in an analysed file (BE-098). The file includes the
package's extension by path, so it does not depend on `phpstan/extension-installer`. The extension
holds the SEC-003 rules: a form request declares `authorize()`, and its `authorize()` does not
always return `true` (identifier `crossStack.noBareAuthorizeTrue`). A form request that grants every
caller by design gets an entry in the baseline, which only shrinks.

## `pint.json`

Pint's `laravel` preset plus one rule, `declare_strict_types`
([ADR 0089](../../../../docs/decisions/0089-formatter-config-and-strict-types.md)):
rule BE-001 requires every namespaced PHP file to declare strict types, Pint adds the
declaration, and `tests/Unit/CrossStackStandard/StrictTypesTest.php` checks it. Each rule a
project adds beyond the preset needs a reason of its own (BE-002). In a new project Pint runs once
at adoption and adds the declaration everywhere. An existing project gets the file without that
rule, because the declaration changes how the code it is added to runs: its loose files go into
the BE-001 allowlist, and the project turns the rule on once that list is empty.

## `tests/Pest.php`

Pest's bootstrap, for a project that has none: it binds the project's `Tests\TestCase` to the
Feature tests, which the feature gates need to run in the booted app. A project with its own
`tests/Pest.php` keeps it.

## `phpunit.merge.xml`

Merged into the project's `phpunit.xml`. Each attribute of its `<phpunit>` element is set on the
project's root element, so an incomplete or a risky test fails the run instead of passing as a
notice ([ADR 0039](../../../../docs/decisions/0039-backend-testing-floor.md)); `failOnSkipped`
stays off, so a test may still skip when an extension or a service it needs is missing. Every
`<env>` element of the project's `<php>` block gets `force="true"`, so a variable already set
where the suite runs cannot override the value the suite is written against
([ADR 0090](../../../../docs/decisions/0090-ci-contract.md)). The project's test suites, source
and other settings are kept.

## `composer.merge.json`

The Composer scripts every Laravel project under the Standard runs, added to the project's own:

| Script            | Runs                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ |
| `lint`            | `pint --test`: the formatting check, which changes no file                                                         |
| `format`          | `pint`: formats the code                                                                                           |
| `analyse`         | PHPStan with the settings of `phpstan.neon.dist`, which the command line never narrows                             |
| `standard`        | the project tool's checks: the manifest, the allowlists, the PHPStan floor and error budget, and the PHPUnit flags |
| `test`            | the suite on uncached configuration; `--fail-on-incomplete` repeats the PHPUnit setting                            |
| `check`           | every check CI runs: `lint`, `analyse`, `standard` and `test` so far                                               |
| `check:fast`      | what the Stop gate runs before Claude ends a turn, within its budget (90 seconds by default)                       |
| `baseline:update` | regenerates `phpstan-baseline.neon`, then fails if the error budget grew since the last commit                     |

The kit's `test` replaces the Laravel skeleton's script of the same name, which it extends.
`standard` runs `.cross-stack/bin/cross-stack.mjs`: `check-standard-config` (PROC-001),
`check-allowlists` (PROC-014), `check-phpstan-config` (BE-004, BE-098),
`check-baselines phpstan` (BE-005), `check-security-suites runner-flags` (BE-107, which also
fails a `--do-not-fail-on-incomplete` or `--do-not-fail-on-risky` in a Composer script or a GitHub
Actions workflow) and `check-workflows quality-audit` (CI-008, which reads the CI workflows, not the
network, and requires the Laravel job's blocking `composer audit --locked` step). The error budget is the baseline's counts, the other `ignoreErrors` entries and
the inline `@phpstan-ignore` lines; without `--base` it is compared with the last commit, so a
budget grown in the working tree fails `check` and the Stop gate, and in a pull request CI passes
the base branch as `--base`. The coverage floor (`test:coverage`, measured at adoption) joins
`check` with its gate, as rule CI-001 requires; `check:fast` never runs coverage
([ADR 0091](../../../../docs/decisions/0091-coverage-floors.md)).

## `vendor/laravel/`

The Laravel gate package, `o6b7/cross-stack-standard-laravel`: the classes the Laravel Pest gates
use to read the project's manifest, its allowlists and the routes the tests hand them, and the
PHPStan extension that the Laravel PHPStan rules register in. The plugin build copies it from `packages/laravel/` in the Standard's
repository, so it is never edited here
([ADR 0017](../../../../docs/decisions/0017-vendored-gate-packages.md)).
