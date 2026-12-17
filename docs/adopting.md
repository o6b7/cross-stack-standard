# Adopting the Standard

`adopt` brings an existing project under the Standard; `new-project` creates one that starts under
it. Both are skills you run yourself (`/cross-stack-standard:adopt`,
`/cross-stack-standard:new-project`); Claude never starts them on its own. The decisions behind
this page are [ADR 0023](decisions/0023-adopter-manifest-and-upgrade.md) (manifest, adopt and
upgrade), [ADR 0010](decisions/0010-opt-in-modules.md) (modules) and
[ADR 0008](decisions/0008-tiers-and-invariants.md) (tiers).

> **What adopting installs today.** It records how the project adopted the Standard and sets up the
> Claude Code side: the manifest, the project tool, the managed `CLAUDE.md` block, path-scoped rule
> files and permission rules. Six rules are GUARDED by shipped hooks. In a Laravel app it also
> installs the Laravel kit's gates, which hold twenty rules: Pest tests, PHPStan rules, Pint and
> PHPStan configuration, Composer scripts and CI workflows
> ([what the Laravel kit installs](#what-the-laravel-kit-installs)). The remaining 359 rules are
> REVIEW, so the active agent follows them through the skill and review checks them. A Next.js or
> Expo app gets no gate configuration yet: ESLint, dependency-cruiser and the other web and mobile
> gates arrive in 0.x releases, and `/cross-stack-standard:upgrade` brings them in. See the
> [roadmap](../ROADMAP.md).

## Decide four things

`adopt` asks about anything it cannot detect. Knowing the answers up front makes it quick.

| Decision | Options                                                                  | Notes                                                                                                                                                                                            |
| -------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tracks   | `laravel`, `web`, `mobile` (one or more)                                 | Detected from `composer.json` and `package.json` files; every detected track is reported ([ADR 0018](decisions/0018-project-detection.md)).                                                      |
| Profile  | `next` for the `web` track                                               | Next.js 16 App Router ([ADR 0072](decisions/0072-nextjs-16-only.md)). The `react-spa` profile ships after 1.0 ([ADR 0075](decisions/0075-react-spa-profile-after-1-0.md)).                       |
| Tier     | `1` or `2`                                                               | Tier 1: the ten invariants, for every project. Tier 2: the full Standard, for a project that meets two or more triggers: it is multi-tenant, several developers work on it, or it is long-lived. |
| Modules  | `api-contract`, `i18n`, `bff-auth`, `tenancy`, `design`, `browser-check` | Defaults follow from tracks and locales ([ADR 0011](decisions/0011-default-module-set.md)); `observability` is planned after 1.0.                                                                |

Tier 2 is a product decision, so `adopt` asks instead of guessing. Declining Tier 2 when two
triggers hold is allowed; the rule that asks for a recorded reason, PROC-002, is off by default
([ADR 0110](decisions/0110-narrow-default-tier-1.md)).

## Greenfield: a new project

In an empty folder:

```text
/cross-stack-standard:new-project
```

`new-project` scaffolds each track with the framework's official generator at a pinned version and
then runs `adopt`. A new project starts with the strict defaults: nothing to baseline, nothing to
allowlist.

## Brownfield: an existing project

In the repository root:

```text
/cross-stack-standard:adopt
```

`adopt` is conservative with existing code:

- **It never weakens a stricter configuration.** In the settings it merges, a `deny` rule stays
  `deny`, a plugin someone switched off stays off, and no `allow` rule is added. A Laravel app
  that already has a PHPStan configuration keeps it, and a level above the Standard's starting
  level becomes the project's floor. As further gate configurations ship, `adopt` compares an
  existing coverage floor or size or complexity limit in the same way and keeps the stricter
  value.
- **It merges, never overwrites.** The managed block goes between
  `<!-- cross-stack-standard:begin -->` and `<!-- cross-stack-standard:end -->` in `CLAUDE.md`.
  Content outside the markers stays as it is, including what `create-next-app` and
  `create-expo-app` wrote there, and `AGENTS.md` is never edited.
- **Existing violations become recorded debt, not failures.** When a gate lands, today's
  violations go into its native baseline (the PHPStan baseline, ESLint bulk suppressions,
  dependency-cruiser known violations, a jscpd baseline), or into dated allowlist entries for a
  gate without one. Baselines are shrink-only: new violations fail, and fixing old ones shrinks
  the file ([ADR 0005](decisions/0005-explicit-exceptions.md)). In a Laravel app `adopt` generates
  the PHPStan baseline and asks, for each finding of a Pest gate, whether to fix it or record it.

## What adopt writes

| Path                               | Purpose                                                                                                                                                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.cross-stack/standard.json`       | The manifest: adopted version, tracks, profile, tier, modules, locales and hook settings, validated by the published schema.                                                                   |
| `.cross-stack/bin/cross-stack.mjs` | The project tool: one Node.js file with no dependencies and no network access. It runs `check-standard-config`, `check-allowlists`, `check-next-floor` and `doctor`.                           |
| `CLAUDE.md` (managed block)        | The Tier-1 invariants and pointers, by rule ID, kept under 200 lines including any imported `AGENTS.md` (PROC-029).                                                                            |
| `.claude/rules/<track>.md`         | Path-scoped rule files for each track. Claude Code loads one when Claude reads a matching file (not when it creates one).                                                                      |
| `.claude/settings.json`            | Merged, never replaced: the plugin enablement (PROC-004) and permission rules, `ask` for gate configurations and the manifest, `deny` for baselines. Optionally a `ref` that pins the release. |

Plugins cannot ship rule files, permission rules or a `CLAUDE.md` that loads, which is why `adopt`
copies these into the project ([ADR 0015](decisions/0015-plugin-distribution.md),
[ADR 0022](decisions/0022-context-budget.md)). `adopt` shows the whole plan and writes nothing until
you agree; after that, Claude Code asks before each write under `.claude/` (outside
bypass-permissions mode) and the plugin's own hook asks before each write under `.cross-stack/`.
A track that lives in a subdirectory (for example `api/`) gets its rule-file globs and permission
entries prefixed with that directory. Every field is described in [Configuration](configuration.md).

Commit all of it. Review the diff like any other pull request: the manifest is the record of what
the project agreed to.

## What the Laravel kit installs

For a `laravel` track, `adopt` runs the plugin's kit installer
([ADR 0116](decisions/0116-kit-installer-and-install-record.md)). It shows a plan first and
writes after you agree. The installer starts no package manager; `adopt` then asks before it runs
Composer for the packages the gates run on (Pest, Larastan, Pint and the kit's gate package).

| Path                                                                                             | How it is applied                                                                                                                                                   |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/Unit/ArchTest.php`, `tests/Unit/CrossStackStandard/`, `tests/Feature/CrossStackStandard/` | The gate tests. The kit owns them: `upgrade` replaces one you have not edited.                                                                                      |
| `.cross-stack/vendor/laravel/`                                                                   | The gate package (PHPStan rules and the checks the tests call), installed by Composer from this directory. Owned by the kit.                                        |
| `.github/workflows/laravel.yml`                                                                  | The reusable CI workflow. Owned by the kit.                                                                                                                         |
| `.github/workflows/quality.yml`                                                                  | The workflow that calls it, written when the project has none. Yours afterwards.                                                                                    |
| `phpstan.neon.dist`, `pint.json`, `tests/Pest.php`                                               | Written when the project has none. Yours afterwards: the project tool's checks hold the PHPStan floor.                                                              |
| `composer.json`                                                                                  | Merged: the `lint`, `format`, `analyse`, `standard`, `test`, `check`, `check:fast` and `baseline:update` scripts, and the gate package as a development dependency. |
| `phpunit.xml`                                                                                    | Merged: the settings that make an incomplete or risky test fail the run, and `force="true"` on the test environment.                                                |
| `.cross-stack/kit-files.json`                                                                    | The record of the files the kit owns and their hashes, which `upgrade` reads.                                                                                       |

`composer check` then runs Pint, PHPStan, the project tool's checks and the test suite; the Stop
gate runs `composer check:fast` before Claude ends a turn; and the workflow runs the same checks
on every pull request. A script, a test or a configuration file that the project already has and
defines differently is kept, and `adopt` asks what to do with it.

A new project starts strict: PHPStan at level 8, strict types in every file, and no baseline or
allowlist, so `adopt` fixes the few findings of the Laravel skeleton in code. An existing project
starts at PHPStan level 6 with its current errors in a baseline, keeps its files as they are
(Pint does not add `declare(strict_types=1)` to existing code), and records each remaining finding
as a dated allowlist entry or fixes it, as you decide. The floor only rises from there.

In an existing project the gates can write their findings to a file, and the installer turns the
rules you choose into dated allowlist entries:

```sh
CROSS_STACK_STANDARD_RECORD_FINDINGS=/tmp/findings.jsonl php vendor/bin/pest tests/Unit/CrossStackStandard tests/Feature/CrossStackStandard
node "<plugin root>/scripts/kit.mjs" allowlist --root . --findings /tmp/findings.jsonl
node "<plugin root>/scripts/kit.mjs" allowlist --root . --findings /tmp/findings.jsonl --rule BE-001,SEC-013 --owner @your-team --expires 2027-06-30 --write
```

The first `allowlist` command prints how many findings each rule has and writes nothing. The
second adds an entry for each finding of the rules it names, and keeps the entries a file already
has. Recording changes no verdict: the gate fails until the entry exists, and again the day after
the entry expires. API routes without authentication (SEC-005) are worth reading one by one before
any of them is recorded: a route that is public by design belongs in `rules.SEC-005.publicRoutes`,
and any other is a vulnerability.

To see which gates a project has at any time:

```sh
node "<plugin root>/scripts/kit.mjs" status --root .
```

`/cross-stack-standard:doctor` runs it for you.

## Exceptions: allowlists with an expiry date

A rule that allows exceptions reads them from `.cross-stack/allowlists/<RULE-ID>.json`, a file you
create when you need the first exception:

```json
{
  "rule": "WEB-001",
  "entries": [
    {
      "match": "src/components/UserCard.tsx",
      "reason": "Renamed with the design-system migration; import sites move first.",
      "expires": "2027-03-31",
      "owner": "@your-team"
    }
  ]
}
```

Every entry needs a `match` (in the form the rule's gate documents), a `reason`, an `owner` and an
`expires` date. An entry is valid through its expiry date (UTC) and fails the check the day after.
By default an expiry may lie at most 365 days ahead (`allowlistMaxDays` in the manifest), so an
exception cannot be made permanent with a far-future date (PROC-014). Check the files at any time:

```sh
node .cross-stack/bin/cross-stack.mjs check-allowlists
node .cross-stack/bin/cross-stack.mjs check-standard-config
```

Both print one finding per line and exit `1` on a failure, so they drop straight into CI.

## Modules after adoption

Modules are installed and removed as whole units: files, registration, route groups, seeds and
tests ([ADR 0010](decisions/0010-opt-in-modules.md)). To turn one on, set it to `true` in the
manifest and run `/cross-stack-standard:adopt` again: on a project already at the plugin's version
it keeps your settings and installs what is missing. `design` follows impeccable, and `browser-check`
is on when adopt records consent for Playwright MCP or Chrome DevTools MCP; the other modules record the
choice, and their rules apply as guidance.
To turn a module off, set it to `false` and remove what it installed. The `i18n` module also needs a
`locales` list whose first entry is the source locale.

## Companion plugins

Adopt offers five companion plugins in one question: caveman, impeccable, the Figma MCP server,
Playwright MCP for routine browser checks, and Chrome DevTools MCP for advanced diagnostics. Each
comes from the Standard's marketplace, pinned to a reviewed commit, and is installed only when you
approve it: impeccable, Figma, Playwright and Chrome DevTools MCP at project scope for the whole
team, caveman at user scope. New plugins load in the next session. Read
[Security](security.md#third-party-modules) for what each one can reach, and run
`/cross-stack-standard:doctor` later to find missing, duplicate or hand-copied copies
([ADR 0106](decisions/0106-companion-plugins.md),
[ADR 0108](decisions/0108-playwright-mcp-for-browser-checks.md)).

## Rolling out to a team

1. Commit `.cross-stack/`, the managed block, `.claude/rules/` and `.claude/settings.json`, which
   also enables the project-scope companion plugins for the team. Never commit `.claude/settings.local.json` or `CLAUDE.local.md`.
2. Pin the plugin to a release in `.claude/settings.json` (the snippet in the
   [README](../README.md#team-rollout)), so everyone runs the same version and upgrades arrive as
   reviewed pull requests.
3. Protect the gate files with CODEOWNERS and a branch ruleset that requires review; the
   plugin's PreToolUse check stops agents in the moment, and review catches everything else
   ([ADR 0021](decisions/0021-gate-file-protection.md)).
4. Run the project tool's checks in CI until the Standard's reusable workflows land.

## Undoing an adoption

To pause the Standard, opt out ([README](../README.md#opting-out)). To remove it, delete
`.cross-stack/`, the managed block between its markers, the `.claude/rules/` files it added and its
entries in `.claude/settings.json`, then disable or uninstall the plugin. Uninstalling the plugin
does not touch files it wrote into your repository.

```sh
claude plugin uninstall cross-stack-standard@cross-stack-standard --scope project   # or --scope user
claude plugin marketplace remove cross-stack-standard   # also uninstalls what you installed from it
```

Companions installed from the Standard's marketplace go with it when you remove the marketplace;
reinstall any you want to keep from their own marketplaces.
