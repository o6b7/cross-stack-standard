<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Rules

Every rule of the Cross-Stack Standard, generated from the rule registry
(`registry/rules.json`). A rule states one enforceable property and carries an honesty label:

- **FORCED**: a gate fails the build on every violation; it is enforced structurally, with no
  known way around it.
- **GUARDED**: a gate fails the build on the direct form; the rule lists its known evasions.
- **REVIEW**: no gate yet; code review applies the rule.

Every rule also names its **target**: the level it reaches once its gate and both fixtures
ship. A rule enters the registry as REVIEW with its target, and the change that ships its gate
promotes it. A rule whose target is REVIEW stays a code-review rule.

A rule is FORCED or GUARDED only when its gate ships and its violation fixture has been seen
failing. The CI fixtures job proves that for every rule: it runs `node scripts/run-fixtures.mjs`
and then `node scripts/check-registry.mjs --fixture-report` on the report. Plain
`node scripts/check-registry.mjs` checks the gates, fixture definitions, decision records and
rule-ID citations, not the fixture results.

## Counts

385 rules: 0 FORCED, 6 GUARDED, 379 REVIEW; 321 awaiting promotion to a gated level. Target levels: 100 FORCED, 227 GUARDED, 58 REVIEW.

| Level | Enforcement | Target |
| --- | --- | --- |
| FORCED | 0 | 100 |
| GUARDED | 6 | 227 |
| REVIEW | 379 | 58 |
| Total | 385 | 385 |

| Track | FORCED | GUARDED | REVIEW | Target FORCED | Target GUARDED | Target REVIEW | Total |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [Laravel](laravel.md) | 0 | 0 | 151 | 48 | 84 | 19 | 151 |
| [Web](web.md) | 0 | 0 | 88 | 19 | 56 | 13 | 88 |
| [Mobile](mobile.md) | 0 | 0 | 52 | 13 | 32 | 7 | 52 |
| [Web and mobile](client.md) | 0 | 0 | 44 | 18 | 21 | 5 | 44 |
| [Shared](shared.md) | 0 | 6 | 44 | 2 | 34 | 14 | 50 |

## Tier-1 invariants

Tier 1 applies to every adopting project: at most ten invariants
([ADR 0008](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0008-tiers-and-invariants.md)), each held by the tier 1 rules that name it. A rule
that belongs to a module applies once the project turns that module on. Tier 2 rules apply
once the project declares Tier 2.

127 of the 385 rules are tier 1; 258 are tier 2.

### 1. Stack-first

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [UI-005](web/UI-005.md) | Style with one system: no preprocessor stylesheets, CSS-in-JS modules or &lt;style jsx> blocks | Web | core | REVIEW | GUARDED |
| [PROC-005](shared/PROC-005.md) | Record the stack table in the manifest, every concern filled and every named package installed | Shared | core | REVIEW | GUARDED |
| [PROC-006](shared/PROC-006.md) | Prefer the installed library's idiomatic API, then its escape hatch, and explain hand-written code | Shared | core | REVIEW | REVIEW |
| [PROC-007](shared/PROC-007.md) | Install at most one library per concern, test runners included | Shared | core | REVIEW | GUARDED |
| [PROC-008](client/PROC-008.md) | Import a deprecated library only inside its declared legacy paths, so new code uses the winner | Web and mobile | core | REVIEW | GUARDED |
| [PROC-009](shared/PROC-009.md) | Land each new runtime dependency with an ADR that names the alternatives considered | Shared | core | REVIEW | GUARDED |

### 2. Server authority

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [SEC-003](laravel/SEC-003.md) | Declare authorize() in every FormRequest and never return a constant true from it | Laravel | core | REVIEW | FORCED |
| [SEC-004](laravel/SEC-004.md) | Resolve every non-public route to an existing policy ability, and allowlist public routes | Laravel | core | REVIEW | GUARDED |
| [SEC-005](laravel/SEC-005.md) | Require authentication on every non-public API route | Laravel | core | REVIEW | FORCED |
| [SEC-034](web/SEC-034.md) | Re-verify the session in every Route Handler and Server Action, and authorize in the backend | Web | core | REVIEW | GUARDED |
| [SEC-058](client/SEC-058.md) | Use client permission checks only to hide or disable UI, and authorize every action on the server | Web and mobile | core | REVIEW | REVIEW |
| [PROC-010](shared/PROC-010.md) | Keep business rules on the backend, and name and test the source of any deliberate client mirror | Shared | core | REVIEW | REVIEW |

### 3. Credentials are short-lived, revocable and never script-readable

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [SEC-010](laravel/SEC-010.md) | Revoke the current access token on logout | Laravel | core | REVIEW | FORCED |
| [SEC-011](laravel/SEC-011.md) | Give access tokens a finite expiration at or below the configured bound | Laravel | core | REVIEW | FORCED |
| [SEC-036](web/SEC-036.md) | Write session cookies per the cookie contract: \_\_Host- prefix, HttpOnly, Secure, explicit SameSite | Web | `bff-auth` | REVIEW | GUARDED |
| [SEC-038](web/SEC-038.md) | Never hand the token to page JavaScript in the login response | Web | `bff-auth` | REVIEW | GUARDED |
| [SEC-046](web/SEC-046.md) | Use browser storage only through the storage module, and sessionStorage never | Web | core | REVIEW | GUARDED |
| [SEC-049](mobile/SEC-049.md) | Keep auth tokens only in the OS secure store and credentials out of the storage module | Mobile | core | REVIEW | REVIEW |
| [SEC-050](mobile/SEC-050.md) | Import unencrypted key-value stores only from the storage module | Mobile | core | REVIEW | FORCED |
| [SEC-052](mobile/SEC-052.md) | Import the secure store only in the credential wrapper, used only by the API client and auth | Mobile | core | REVIEW | GUARDED |
| [SEC-053](mobile/SEC-053.md) | Send the secure-store bearer token and JSON Accept and locale headers on every API request | Mobile | core | REVIEW | GUARDED |

### 4. Untrusted input is hardened at the boundary

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [SEC-001](laravel/SEC-001.md) | Call no insecure PHP functions such as eval, exec, md5, sha1, unserialize or rand | Laravel | core | REVIEW | GUARDED |
| [SEC-002](laravel/SEC-002.md) | Map GET and HEAD routes only to index, show or allowlisted read actions | Laravel | core | REVIEW | GUARDED |
| [SEC-006](laravel/SEC-006.md) | Rate-limit every unauthenticated API route with a bounded limiter | Laravel | core | REVIEW | GUARDED |
| [SEC-012](laravel/SEC-012.md) | Expose no exception message, class or trace in error responses when debug is off | Laravel | core | REVIEW | GUARDED |
| [SEC-013](laravel/SEC-013.md) | Persist only validated input in write actions, never raw request input | Laravel | core | REVIEW | GUARDED |
| [SEC-014](laravel/SEC-014.md) | Pair a key-only guarded model with the strip middleware, creating hook and validated writes | Laravel | core | REVIEW | GUARDED |
| [SEC-035](web/SEC-035.md) | Refuse cross-site, missing and null origins on mutating requests in the same-origin check | Web | `bff-auth` | REVIEW | FORCED |
| [SEC-047](web/SEC-047.md) | Write no raw HTML sinks such as dangerouslySetInnerHTML, innerHTML or document.write | Web | core | REVIEW | GUARDED |
| [SEC-067](web/SEC-067.md) | Call the shared same-origin check in every mutating Route Handler | Web | `bff-auth` | REVIEW | GUARDED |
| [SEC-068](web/SEC-068.md) | List only exact hosts as Server Action allowed origins, never null or a wildcard | Web | `bff-auth` | REVIEW | GUARDED |

### 5. One generated wire contract, when the api-contract module is on

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [BE-025](laravel/BE-025.md) | Build JSON responses only through the sanctioned response path; never hand-roll them | Laravel | `api-contract` | REVIEW | FORCED |
| [BE-026](laravel/BE-026.md) | Emit the configured success shape exactly: no ad-hoc top-level keys and no double data wrapping | Laravel | `api-contract` | REVIEW | GUARDED |
| [BE-027](laravel/BE-027.md) | Render every API exception as RFC 9457 problem details from one renderer, with errors on 422 | Laravel | `api-contract` | REVIEW | GUARDED |
| [BE-099](laravel/BE-099.md) | Export the OpenAPI document with scramble:export --fail-on-unknown on every CI run | Laravel | `api-contract` | REVIEW | GUARDED |
| [WEB-018](web/WEB-018.md) | Use the generated contract types for every wire shape; never redeclare one by hand | Web | `api-contract` | REVIEW | GUARDED |
| [MOB-019](mobile/MOB-019.md) | Take backend resource and enum types from the generated, committed API contract | Mobile | `api-contract` | REVIEW | GUARDED |
| [CI-006](shared/CI-006.md) | Regenerate the client API types from the exported contract in CI and fail on any diff | Shared | `api-contract` | REVIEW | GUARDED |
| [CI-007](shared/CI-007.md) | Pin the backend's published OpenAPI artifact in a standalone client and fail CI on type drift | Shared | `api-contract` | REVIEW | GUARDED |
| [CI-017](laravel/CI-017.md) | Publish a backend-only repository's OpenAPI document as a versioned artifact after its export | Laravel | `api-contract` | REVIEW | GUARDED |

### 6. Secrets and the supply chain are protected

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [SEC-045](web/SEC-045.md) | Resolve Next.js at or above the Standard's security floor | Web | core | REVIEW | FORCED |
| [SEC-061](shared/SEC-061.md) | Inject production secrets at runtime from the platform, never commit or bake them in | Shared | core | REVIEW | REVIEW |
| [SEC-062](shared/SEC-062.md) | Give quality jobs no secrets, so no build or test step can need a runtime secret | Shared | core | REVIEW | GUARDED |
| [SEC-063](shared/SEC-063.md) | Commit no secret: run a pinned secret scanner over every commit range in CI | Shared | core | REVIEW | GUARDED |
| [SEC-064](shared/SEC-064.md) | Keep env example files to keys and placeholders, never secret values | Shared | core | REVIEW | GUARDED |
| [SEC-065](shared/SEC-065.md) | Pin third-party tooling: actions to full commit SHAs, MCP servers and CLI tools to exact versions | Shared | core | REVIEW | GUARDED |
| [CI-008](shared/CI-008.md) | Audit production dependencies for known vulnerabilities in every quality job | Shared | core | REVIEW | GUARDED |

### 7. The project is declared and green

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [BE-001](laravel/BE-001.md) | Declare strict_types=1 in every namespaced PHP file | Laravel | core | REVIEW | FORCED |
| [BE-002](laravel/BE-002.md) | Format PHP with Pint against a committed configuration that names its preset | Laravel | core | REVIEW | FORCED |
| [BE-003](laravel/BE-003.md) | Pass Larastan at the project's level, with every parameter, return and property typed | Laravel | core | REVIEW | FORCED |
| [BE-004](laravel/BE-004.md) | Keep the effective Larastan level, analysed paths and unmatched-ignore reporting at the floor | Laravel | core | REVIEW | GUARDED |
| [BE-013](laravel/BE-013.md) | Meet the configured backend test-coverage floor | Laravel | core | REVIEW | GUARDED |
| [WEB-021](client/WEB-021.md) | Write no explicit any, form edit state and view-model bridges included | Web and mobile | core | REVIEW | FORCED |
| [WEB-022](client/WEB-022.md) | Lint with the framework preset plus the strict and stylistic type-checked TypeScript configs | Web and mobile | core | REVIEW | FORCED |
| [WEB-024](client/WEB-024.md) | Run the formatter in check mode in every JavaScript check chain | Web and mobile | core | REVIEW | GUARDED |
| [WEB-030](web/WEB-030.md) | Meet the configured unit-test coverage floors | Web | core | REVIEW | GUARDED |
| [MOB-026](client/MOB-026.md) | Type-check every JavaScript track in TypeScript strict mode | Web and mobile | core | REVIEW | GUARDED |
| [MOB-031](mobile/MOB-031.md) | Meet the configured mobile unit-test coverage floors | Mobile | core | REVIEW | GUARDED |
| [I18N-009](laravel/I18N-009.md) | Leave no server locale plumbing behind while the i18n module is off | Laravel | core | REVIEW | GUARDED |
| [PROC-001](shared/PROC-001.md) | Declare tracks, tier and modules in a schema-valid manifest that covers every detected stack | Shared | core | REVIEW | FORCED |
| [PROC-002](shared/PROC-002.md) | Declare Tier 2 when at least two tier triggers hold, or record why it is declined | Shared | core | REVIEW | GUARDED |
| [PROC-003](shared/PROC-003.md) | Install each declared track and module as a complete unit, and leave no substrate of the others | Shared | core | REVIEW | GUARDED |
| [PROC-021](shared/PROC-021.md) | Before claiming done, re-read the diff, run the checks and report their real output verbatim | Shared | core | REVIEW | REVIEW |
| [PROC-022](shared/PROC-022.md) | Pass the fast gate before an agent session ends | Shared | core | GUARDED | GUARDED |
| [CI-001](laravel/CI-001.md) | Run format, analysis, tests with the coverage floor and baseline growth in the Laravel chain | Laravel | core | REVIEW | GUARDED |
| [CI-002](web/CI-002.md) | Run typecheck, lint, format, boundaries, dead code and tests with coverage in the web chain | Web | core | REVIEW | GUARDED |
| [CI-003](web/CI-003.md) | Run the production build in the web quality job | Web | core | REVIEW | GUARDED |
| [CI-004](mobile/CI-004.md) | Run typecheck, lint, structure, format, boundaries, dead code and covered tests in the mobile chain | Mobile | core | REVIEW | GUARDED |
| [CI-005](mobile/CI-005.md) | Bundle the app with expo export in the mobile quality job | Mobile | core | REVIEW | GUARDED |
| [CI-009](shared/CI-009.md) | Run every member of each track's check script as its own named CI step | Shared | core | REVIEW | GUARDED |
| [CI-010](client/CI-010.md) | Run ESLint at zero warnings in every JavaScript check chain | Web and mobile | core | REVIEW | GUARDED |
| [CI-011](shared/CI-011.md) | Make every build, deploy or release job depend on the quality job | Shared | core | REVIEW | GUARDED |
| [CI-013](shared/CI-013.md) | Protect the default branch and require the quality check before merge | Shared | core | REVIEW | REVIEW |

### 8. Gates are never weakened

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [BE-005](laravel/BE-005.md) | Never let the PHPStan baseline grow | Laravel | core | REVIEW | GUARDED |
| [BE-098](laravel/BE-098.md) | Write every inline PHPStan suppression as @phpstan-ignore with an identifier and a reason | Laravel | core | REVIEW | FORCED |
| [BE-107](laravel/BE-107.md) | Fail the test run on incomplete and risky tests | Laravel | core | REVIEW | GUARDED |
| [MOB-027](client/MOB-027.md) | Ban TypeScript suppression comments except a described @ts-expect-error | Web and mobile | core | REVIEW | FORCED |
| [PROC-011](shared/PROC-011.md) | Keep copied gate files equal to the adopted templates, except inside declared configuration regions | Shared | core | REVIEW | GUARDED |
| [PROC-012](shared/PROC-012.md) | Never delete or weaken a gate to get green; fix the code, record a dated exception or a waiver | Shared | core | REVIEW | REVIEW |
| [PROC-013](shared/PROC-013.md) | Ask the user before an agent edits gate files, baselines, allowlists or CI workflows | Shared | core | GUARDED | GUARDED |
| [PROC-014](shared/PROC-014.md) | Give every allowlist entry a reason and an expiry date, and fail CI once the date has passed | Shared | core | REVIEW | FORCED |
| [PROC-015](client/PROC-015.md) | Never let the ESLint bulk-suppressions file grow | Web and mobile | core | REVIEW | GUARDED |
| [PROC-016](client/PROC-016.md) | Describe the reason in every ESLint disable directive | Web and mobile | core | REVIEW | FORCED |
| [PROC-017](shared/PROC-017.md) | Trust a gate only after seeing it fail on a minimal violation and pass on clean code | Shared | core | REVIEW | REVIEW |
| [PROC-018](shared/PROC-018.md) | Keep every enabled gate with a shipped probe failing on that probe after adopting or upgrading | Shared | core | REVIEW | GUARDED |
| [PROC-025](client/PROC-025.md) | Allow inline ESLint exceptions only as eslint-disable-next-line comments | Web and mobile | core | REVIEW | FORCED |
| [PROC-026](shared/PROC-026.md) | Ask the user before an agent runs a shell command that skips or weakens a gate | Shared | core | GUARDED | GUARDED |
| [PROC-027](client/PROC-027.md) | Never let the dependency-cruiser known-violations baseline grow | Web and mobile | core | REVIEW | GUARDED |
| [PROC-031](client/PROC-031.md) | Name the disabled rules in every ESLint directive and fail unused directives | Web and mobile | core | REVIEW | GUARDED |
| [PROC-032](client/PROC-032.md) | Keep ESLint, TypeScript, @types/node and Node inside the Standard's supported ranges | Web and mobile | core | REVIEW | FORCED |
| [PROC-033](client/PROC-033.md) | Run dependency-cruiser only through the kit wrapper that fails when nothing was cruised | Web and mobile | core | REVIEW | GUARDED |
| [PROC-034](shared/PROC-034.md) | Never let the jscpd duplication baseline grow | Shared | core | REVIEW | GUARDED |

### 9. The locale contract, when the i18n module is on

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [I18N-001](laravel/I18N-001.md) | Take user-visible server messages from translation keys, never literal sentences | Laravel | `i18n` | REVIEW | GUARDED |
| [I18N-003](laravel/I18N-003.md) | Set the locale before authentication, throttling and route-model binding on every API route | Laravel | `i18n` | REVIEW | FORCED |
| [I18N-006](laravel/I18N-006.md) | Keep server lang files in parity across the configured locales | Laravel | `i18n` | REVIEW | FORCED |
| [I18N-007](laravel/I18N-007.md) | Define every statically referenced server translation key in every configured locale | Laravel | `i18n` | REVIEW | GUARDED |
| [I18N-012](web/I18N-012.md) | Use logical-direction utility classes, never physical left and right | Web | `i18n` | REVIEW | GUARDED |
| [I18N-013](client/I18N-013.md) | Use logical properties in style objects, never physical left and right | Web and mobile | `i18n` | REVIEW | GUARDED |
| [I18N-015](web/I18N-015.md) | Reference only translation keys that exist in the source locale's typed web messages | Web | `i18n` | REVIEW | GUARDED |
| [I18N-016](client/I18N-016.md) | Put user-facing copy in message files, not JSX literals | Web and mobile | `i18n` | REVIEW | GUARDED |
| [I18N-019](client/I18N-019.md) | Never render backend \*\_label fields as labels on a client | Web and mobile | `i18n` | REVIEW | GUARDED |
| [I18N-027](web/I18N-027.md) | Set lang and dir on the document root from the active locale | Web | `i18n` | REVIEW | GUARDED |
| [I18N-031](mobile/I18N-031.md) | Reference only translation keys that exist in the source locale's typed mobile resources | Mobile | `i18n` | REVIEW | GUARDED |
| [I18N-033](client/I18N-033.md) | Give every configured locale the source locale's keys, grouping plural forms by base key | Web and mobile | `i18n` | REVIEW | FORCED |
| [I18N-034](client/I18N-034.md) | Leave no locale value empty or whitespace-only | Web and mobile | `i18n` | REVIEW | FORCED |
| [I18N-035](client/I18N-035.md) | Allow a value identical to the source locale's only for an allowlisted key | Web and mobile | `i18n` | REVIEW | FORCED |
| [I18N-036](client/I18N-036.md) | Use the same placeholders for a key in every locale, parsed with the track's message syntax | Web and mobile | `i18n` | REVIEW | FORCED |
| [I18N-037](client/I18N-037.md) | Read multilingual content only through the localized-field helper, never \*\_&lt;locale> keys | Web and mobile | `i18n` | REVIEW | GUARDED |
| [I18N-039](web/I18N-039.md) | Send the active UI locale, not the browser's, as Accept-Language from the web client | Web | `i18n` | REVIEW | GUARDED |
| [I18N-040](client/I18N-040.md) | Read the browser or device locale only in the language module, and never switch it automatically | Web and mobile | `i18n` | REVIEW | GUARDED |
| [I18N-042](client/I18N-042.md) | Match each locale's plural forms to the categories Intl.PluralRules reports for it | Web and mobile | `i18n` | REVIEW | FORCED |

### 10. Tenant isolation, when the tenancy module is on

| ID | Title | Track | Module | Enforcement | Target |
| --- | --- | --- | --- | --- | --- |
| [BE-061](laravel/BE-061.md) | Run the server-owned-field strip middleware first in the resolved API middleware stack | Laravel | `tenancy` | REVIEW | FORCED |
| [BE-062](laravel/BE-062.md) | Apply the active-tenant middleware to every authenticated API route | Laravel | `tenancy` | REVIEW | FORCED |
| [BE-067](laravel/BE-067.md) | Ship the tenant-isolation suites complete, with no todo, skipped or incomplete test | Laravel | `tenancy` | REVIEW | GUARDED |
| [BE-068](laravel/BE-068.md) | Scope list endpoints silently to the caller's tenant: foreign rows absent and totals tenant-only | Laravel | `tenancy` | REVIEW | GUARDED |
| [BE-075](laravel/BE-075.md) | Resolve the tenant from the authenticated user, never from headers, hosts or request parameters | Laravel | `tenancy` | REVIEW | REVIEW |
| [BE-100](laravel/BE-100.md) | Strip server-owned fields from body, query and JSON input, nested keys included | Laravel | `tenancy` | REVIEW | GUARDED |
| [BE-101](laravel/BE-101.md) | Stamp the tenant on create from the acting user, else the pinned context; refuse neither | Laravel | `tenancy` | REVIEW | GUARDED |
| [BE-102](laravel/BE-102.md) | Scope background reads to the pinned tenant context and fail closed when nothing is pinned | Laravel | `tenancy` | REVIEW | GUARDED |
| [SEC-015](laravel/SEC-015.md) | Apply the tenant scope to every model whose table has the tenant column, with no exceptions | Laravel | `tenancy` | REVIEW | FORCED |
| [SEC-016](laravel/SEC-016.md) | Give every table the tenant column unless it is a declared global table | Laravel | `tenancy` | REVIEW | FORCED |
| [SEC-017](laravel/SEC-017.md) | Scope every model with a sub-tenant column by the sub-tenant trait or a dated allowlist entry | Laravel | `tenancy` | REVIEW | FORCED |
| [SEC-018](laravel/SEC-018.md) | Cover every tenant-scoped model and tenant-aware job in the isolation suites | Laravel | `tenancy` | REVIEW | GUARDED |
| [SEC-019](laravel/SEC-019.md) | Validate foreign keys to tenant-scoped tables with the tenant-scoped exists rule | Laravel | `tenancy` | REVIEW | GUARDED |
| [SEC-020](laravel/SEC-020.md) | Pin the tenant or declare cross-tenant access with a reason in every background class | Laravel | `tenancy` | REVIEW | GUARDED |
| [SEC-021](laravel/SEC-021.md) | Answer cross-tenant direct access with 404, never 403 | Laravel | `tenancy` | REVIEW | GUARDED |
| [SEC-069](laravel/SEC-069.md) | Throw when a record is created with an explicit foreign tenant id | Laravel | `tenancy` | REVIEW | GUARDED |

## Index

Each track has an index with one row per rule (ID, title, tier, labels): [Laravel](laravel.md),
[Web](web.md), [Mobile](mobile.md), [Web and mobile](client.md) and [Shared](shared.md). Each rule
has its own page, `<track>/<ID>.md` (for example [BE-001](laravel/BE-001.md)), with its summary,
gate, adoption note and known evasions.
