# Cross-Stack Standard

**Gates, not guidelines.** One engineering standard for Laravel APIs, Next.js web apps, and Expo /
React Native apps, available as a Claude Code plugin and a portable Agent Skill.

> **Status: early release (0.x).** The plugin, its hooks and skills, and the full catalog of 385
> rules are in place. 26 rules are enforced today: six by the plugin's own Claude Code hooks, and
> twenty by the Laravel kit's gates, which `adopt` installs into a Laravel app and which are
> proven against fixtures. No gate checks Next.js or Expo code yet. The other 359 are guidance
> that Claude follows and reviewers check until their track's gates ship. See
> [what is enforced today](#what-is-enforced-today) and the [roadmap](ROADMAP.md).

## What is enforced today

| Area                                                            | Gated today      | Rules                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| How Claude works in your repository: the plugin's hooks         | Yes              | 6 GUARDED: asking before gate files or gate-weakening commands change (PROC-013, PROC-026), the Stop gate that runs your `check:fast` script (PROC-022), lint feedback after each edit (PROC-030), and asking before risky browser or Figma companion actions (SEC-074, SEC-075)                                                                                                                                          |
| The project tool: manifest and allowlist validation             | In a Laravel app | 2, which the Laravel kit's `check` runs once `adopt` has installed it: PROC-014 (FORCED) and PROC-001 (GUARDED); a web or mobile `check` chain will run them too                                                                                                                                                                                                                                                          |
| Your application code: Laravel, Next.js and Expo                | Laravel only     | 17 with gates in the Laravel kit, which `adopt` installs into a Laravel app (Pest tests, PHPStan rules, project-tool checks and CI workflow steps): BE-001 and BE-098 (FORCED); SEC-001, SEC-002, SEC-003, SEC-004, SEC-005, SEC-006, SEC-012, SEC-013, SEC-014, I18N-009, BE-002, BE-003, BE-004, BE-005 and BE-107 (GUARDED). 318 REVIEW (Laravel 134, web 88, mobile 52, web and mobile 44); gates land track by track |
| Everything else every project shares: secrets, supply chain, CI | In a Laravel app | 1, which the Laravel kit's `check` runs: CI-008 (GUARDED), the Laravel workflow's blocking dependency audit; 41 REVIEW                                                                                                                                                                                                                                                                                                    |

The Stop gate runs your project's own `check:fast` script. In a Laravel app `adopt` installs that
script with the kit: Pint, PHPStan, the project tool's checks and the test suite with the gate
tests. A Next.js or Expo app has no kit script yet, so there the gate runs only a `check:fast`
the project defines itself.

## Why

A skill or a style guide cannot enforce anything; a failing build can. The Cross-Stack Standard is
built to turn architecture, security and internationalization rules for Laravel APIs, Next.js web
apps and Expo mobile apps into gates (linters, static analysis, architecture tests, CI steps and
optional Claude Code hooks) that fail when a rule is broken, whoever or whatever wrote the code.
Every rule says honestly which kind of protection it has today, so nobody mistakes a recommendation
for a guarantee.

| Label       | Meaning                                                                                        |
| ----------- | ---------------------------------------------------------------------------------------------- |
| **FORCED**  | A gate fails the build on every violation. There is no known way around it.                    |
| **GUARDED** | A gate fails the build on the direct form of the violation. The rule lists its known evasions. |
| **REVIEW**  | No gate yet. The active agent follows the rule through the skill, and code review checks it.   |

A rule is labelled FORCED or GUARDED only when its gate ships and its violation fixture has been
seen failing in CI ([ADR 0002](docs/decisions/0002-gates-over-guidelines.md),
[ADR 0004](docs/decisions/0004-fail-then-pass.md)). Every rule also records a **target**: the
label it reaches once its gate lands. Today one rule is FORCED, 15 are GUARDED and every other
rule is REVIEW; see [Rule catalog](#rule-catalog) and [How enforcement works](docs/enforcement.md).

Laravel Boost, the Next.js agent docs and Expo's agent skills teach a coding agent its framework.
The Standard covers your architecture across all three stacks and, as its gates ship, fails the
build when a rule is broken. They work together; see the [comparison](docs/comparison.md).

## Install in 60 seconds

In a Claude Code session, in the repository you want to adopt:

```text
/plugin marketplace add o6b7/cross-stack-standard
/plugin install cross-stack-standard@cross-stack-standard
/cross-stack-standard:adopt
```

- `/plugin install` opens the plugin's details, where you **pick the scope**: **User** (every
  project on your machine), **Project** (enabled in the repository's committed
  `.claude/settings.json`; `adopt` also registers the marketplace there, so teammates get the
  plugin once they trust the folder) or **Local** (only you, only in this repository, in
  `.claude/settings.local.json`).
- `/cross-stack-standard:adopt` detects your tracks, asks for your tier, and writes
  `.cross-stack/standard.json` and the Claude Code files described in
  [Adopting](docs/adopting.md).
- From a terminal, the first two steps are `claude plugin marketplace add o6b7/cross-stack-standard`
  and `claude plugin install cross-stack-standard@cross-stack-standard --scope project`.

The Claude Code hooks and project tool need Node.js 22.13 or later on your `PATH`. Without it the
hooks cannot start; Claude Code reports a non-blocking hook error and the session carries on. Use
Claude Code 2.1.296 or later; CI validates the marketplace and plugin with 2.1.296. Earlier
versions are outside the release test baseline.

**Always-on context cost:** Claude Code 2.1.296 reports a plugin projection of about 1,480
tokens, including about 990 for five user-only skills whose descriptions stay out of runtime
context. The core skill description is about 310 tokens, the `playwright` skill about 100 and the
`mechanic` agent about 80; the SessionStart summary is about 90; the managed `CLAUDE.md` block is
about 910 in an adopted project. Runtime `/context` has not yet been measured in an
authenticated session. Figures and method: [release guide](docs/maintainers/release.md#context-budget).

Next: [Getting started](docs/getting-started.md) walks through the first session.

## Use with Gemini CLI, Codex and other coding agents

The provider-neutral core skill is in `skills/cross-stack-standard/`. Gemini CLI can install it
directly from this repository:

```sh
gemini skills install https://github.com/o6b7/cross-stack-standard.git --path skills/cross-stack-standard
```

For Codex, from a clone of this repository, copy the folder into your user skills directory:

```sh
mkdir -p ~/.codex/skills
cp -R skills/cross-stack-standard ~/.codex/skills/
```

Other hosts that support the Agent Skills format can install the same directory through their skill
manager. It includes the rule index, track references and its own MIT license, so it does not depend
on the Claude Code plugin path.

| Host                     | What is included                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------ |
| Claude Code              | Full plugin: commands, hooks and Claude-specific skills                                    |
| Gemini CLI               | The portable skill and bundled rule references                                             |
| Codex                    | The portable skill and bundled rule references                                             |
| Other Agent Skills hosts | The portable skill and bundled rule references, subject to each host's discovery and tools |

The portable skill does not install Claude Code hooks or make Claude slash commands available in
other hosts. Use the project's own check commands there; report which checks actually ran.

## Staying up to date

Claude Code turns auto-update on by default only for Anthropic's official marketplaces (and
marketplaces added from claude.ai). For third-party marketplaces, this one included,
**auto-update is off by default**.

- **Turn it on:** `/plugin` → **Marketplaces** → select `cross-stack-standard` → **Enable
  auto-update**. Claude Code then checks in interactive sessions and shows
  `Plugin updated: … · Run /reload-plugins to apply`. The settings reference also documents
  `"autoUpdate": true` next to `source` on an `extraKnownMarketplaces` entry.
- **Update by hand:**

  ```sh
  claude plugin marketplace update cross-stack-standard
  claude plugin update cross-stack-standard@cross-stack-standard --scope project
  ```

  Use the scope you installed with. In a session, `/plugin` → **Installed** → **Update now** does
  the same.

- **Apply without restarting:** `/reload-plugins`.
- **Pin a release:** add the marketplace at a tag, or set `"ref": "v0.2.0"` in the team settings
  below. A tag ruleset in this repository restricts updating and deleting tags, so a pin keeps
  resolving to the reviewed content. Move to a newer release by editing the `ref`. Do not pin
  `v0.1.0`: its `new-project` skill scaffolds Next.js 16.3.8, which has critical security
  advisories (see the [changelog](CHANGELOG.md)).

  ```text
  /plugin marketplace add o6b7/cross-stack-standard#v0.2.0
  ```

- **No early-access channel.** There is no `#dev` pin to follow
  ([ADR 0026](docs/decisions/0026-no-early-access-channel.md)); contributors run unreleased code
  with `claude --plugin-dir` ([CONTRIBUTING](CONTRIBUTING.md)).
- **Files in your repository do not change when the plugin updates.** Gate files and templates
  that `adopt` copied are updated by `/cross-stack-standard:upgrade`, which proposes the changes on
  a branch for review ([Upgrading](docs/upgrading.md)). Once the gate packages are published,
  package updates will reach them through your dependency updater too.

## Team rollout

Commit this to the repository's `.claude/settings.json`, so everyone who opens the repository in
Claude Code gets the same plugin at the same release:

```json
{
  "extraKnownMarketplaces": {
    "cross-stack-standard": {
      "source": { "source": "github", "repo": "o6b7/cross-stack-standard", "ref": "v0.2.0" }
    }
  },
  "enabledPlugins": { "cross-stack-standard@cross-stack-standard": true }
}
```

Claude Code applies a repository's marketplace settings only after each person accepts the
workspace trust dialog; in untrusted folders, including `claude -p` runs, they are ignored without
a message. Organizations can force-enable or block the plugin, and restrict marketplaces, with
[managed settings](https://code.claude.com/docs/en/plugins/org.md): managed `enabledPlugins`,
`strictKnownMarketplaces` and, if you use `allowManagedHooksOnly`, a managed force-enable so the
plugin's hooks still run.

## What you get per track

| Track                             | Scope                                                                  | Gates and tools (planned)                                                                                                                                                      | Status today                                                                                                                                                                                                               |
| --------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Laravel](docs/tracks/laravel.md) | JSON API: layering, validation, authorization, API contract, tenancy   | Pest architecture presets and tests, custom PHPStan rules on Larastan with a shrink-only baseline, framework-reflection tests, Pint, jscpd, `composer audit`                   | 151 rules: BE-001 FORCED and SEC-001, SEC-002, SEC-003, SEC-004, SEC-005, SEC-006, SEC-012, SEC-013, SEC-014 and I18N-009 GUARDED by Pest tests and PHPStan rules in the kit that `adopt` does not install yet; 140 REVIEW |
| [Web](docs/tracks/web.md)         | Next.js 16 App Router: layers, server state, env, BFF auth, a11y, i18n | ESLint with strict type-checked typescript-eslint and the Standard's own ESLint plugin, dependency-cruiser, Vitest architecture tests, knip, jscpd, Prettier, Playwright + axe | 88 web rules plus 44 shared web and mobile rules, all REVIEW; gates planned                                                                                                                                                |
| [Mobile](docs/tracks/mobile.md)   | Expo: folder contract, storage, API client, RTL contract               | ESLint with eslint-config-expo and the Standard's own plugin, dependency-cruiser, Jest tests, i18n parity checker                                                              | 52 mobile rules plus 44 shared web and mobile rules, all REVIEW; gates planned                                                                                                                                             |
| All tracks                        | Secrets, supply chain, exceptions, CI, working procedure               | gitleaks, dependency audits, lefthook, commitlint, reusable CI workflows, the project tool `.cross-stack/bin/cross-stack.mjs`                                                  | Shared: 50 rules, 6 GUARDED and 44 REVIEW; the project tool's manifest and allowlist checks ship                                                                                                                           |
| Agent Skills layer                | Provider-neutral instructions and rule references                      | `skills/cross-stack-standard/`                                                                                                                                                 | Available to Gemini CLI, Codex and other Agent Skills hosts; no Claude-specific hooks or commands                                                                                                                          |
| Claude Code layer                 | Detection, per-edit feedback, fast gate, gate-file protection          | The plugin's six hook events, seven skills and one agent                                                                                                                       | Hooks and skills ship; four core rules and SEC-074 / SEC-075 for companion consent are GUARDED by CI fixtures                                                                                                              |

The Claude Code hooks already do their work: SessionStart names the project's tracks and tier, and
PreToolUse asks before an edit or shell command touches a gate file. In an adopted project,
PostToolUse also formats and lints each edited file with your installed tools, Stop runs your
`check:fast` script (when the project defines one) before Claude ends a turn, and SessionStart
tells you at startup which of those tools will run. UserPromptSubmit and PostToolUseFailure
support the companion integrations. The four core hook rules and two companion-consent rules are
GUARDED with clean and violation fixtures. The portable Agent Skill gives other hosts the same
rule guidance but does not provide these Claude Code hooks.

## Modules

Modules are opt-in capabilities declared in `.cross-stack/standard.json` and installed as whole
units ([ADR 0010](docs/decisions/0010-opt-in-modules.md)). Defaults follow from the tracks and
locales you declare ([ADR 0011](docs/decisions/0011-default-module-set.md)); an explicit value
always wins.

**Companion plugins.** The marketplace also pins five third-party plugins to reviewed commits:
caveman (terse replies, off until `/caveman`), impeccable (design review), the Figma MCP server,
Playwright MCP for routine browser checks and Chrome DevTools MCP for advanced diagnostics.
`/cross-stack-standard:adopt` offers them in one question and installs only the ones you approve
([ADR 0106](docs/decisions/0106-companion-plugins.md),
[ADR 0108](docs/decisions/0108-playwright-mcp-for-browser-checks.md)).

| Module          | What it adds                                                                  | Default                                               |
| --------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------- |
| `api-contract`  | Resource success shape, RFC 9457 problem details, generated TypeScript types  | On with the `laravel` track                           |
| `i18n`          | Configured locales, RTL derived per locale, parity, logical-direction styling | On when `locales` lists more than one locale          |
| `bff-auth`      | Cookie BFF for Next.js in front of the API: session, CSRF, header allow-list  | On with `web` (profile `next`) and `laravel`          |
| `tenancy`       | Tenant scoping that fails closed, isolation suites, background tenant context | Off                                                   |
| `design`        | Rules for the impeccable companion: audit, critique and polish of UI changes  | On when adopt installs impeccable                     |
| `browser-check` | Routine Playwright MCP checks; Chrome DevTools MCP for advanced diagnostics   | On when adopt records consent for either browser tool |
| `observability` | Error tracking across stacks (planned after 1.0)                              | Off                                                   |

```json
{
  "$schema": "https://raw.githubusercontent.com/o6b7/cross-stack-standard/v0.2.0/plugins/cross-stack-standard/data/standard.schema.json",
  "version": "0.2.0",
  "tracks": ["laravel", "web"],
  "profile": "next",
  "tier": 2,
  "modules": { "api-contract": true, "bff-auth": true, "i18n": true, "tenancy": false },
  "locales": ["en", "ar"]
}
```

The schema is published with every release; `$schema` points at the one for the version you
adopted, so editors complete and validate the file. Hook settings live under `hooks` in the same
file. Every field, default and environment variable is in [Configuration](docs/configuration.md).

## Rule catalog

The [rule catalog](docs/rules/README.md) is generated from the single registry,
[`registry/rules.json`](registry/rules.json): **385 rules**, each citing a
[decision record](docs/decisions/README.md).

| Level   | Enforcement today | Target |
| ------- | ----------------- | ------ |
| FORCED  | 0                 | 100    |
| GUARDED | 6                 | 227    |
| REVIEW  | 379               | 58     |

321 rules are waiting for their gate; 58 stay code-review rules by design. By scope: Laravel 151,
web 88, mobile 52, web and mobile 44, shared 50. 127 rules are Tier 1 (every adopting project);
258 are Tier 2 (multi-tenant, team or long-lived projects).

## Arabic and RTL, first-class

Right-to-left support is designed in, not bolted on. Declare `"locales": ["en", "ar"]` and the
`i18n` module derives each locale's direction from a fixed list of right-to-left locales.

| Area               | What the Standard requires                                                           | Rules                                            |
| ------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------ |
| Logical direction  | `ms-*`/`me-*`, `text-start`, logical style properties; never physical left and right | I18N-012, I18N-013, I18N-014                     |
| Locale file parity | Same keys, no empty values, no untranslated copies, same placeholders, plural forms  | I18N-033, I18N-034, I18N-035, I18N-036, I18N-042 |
| Web routing        | Locale-prefixed URLs, no auto-detection, `lang` and `dir` on the document root       | I18N-021, I18N-026, I18N-027                     |
| Mobile direction   | `supportedLocales` declared; direction changes only in one `setAppLanguage()`        | I18N-029, I18N-030                               |
| Server messages    | Translation keys, locale set before auth and throttling, recipient locale for mail   | I18N-001, I18N-002, I18N-003                     |

**Enforced now:** none of these by a gate. They are REVIEW rules that Claude follows
through the portable skill and Claude Code's `audit` reports; 37 of the 43 i18n rules have a FORCED or GUARDED target, and
their gates (the Standard's `no-physical-direction` ESLint rule, the parity checker, routing tests
and the Expo config check) are on the [ROADMAP](ROADMAP.md). Details:
[Internationalization and RTL](docs/i18n-rtl.md).

## Opting out

| Scope                           | How                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| One project, every hook         | The line `cross-stack-standard: declined` in `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md`           |
| One project, from configuration | `"disabled": true` in `.cross-stack/standard.json`                                                           |
| One session or shell            | `CROSS_STACK_STANDARD_DISABLE=1 claude`                                                                      |
| Only the Stop gate              | `CROSS_STACK_STANDARD_STOP_GATE=0`, or `"hooks": { "stop": { "enabled": false } }` in the manifest           |
| Only the subagent model default | `"hooks": { "preToolUse": { "agentModels": {} } }` in the manifest                                           |
| The whole plugin, for you       | `"cross-stack-standard@cross-stack-standard": false` under `enabledPlugins` in `.claude/settings.local.json` |

An opted-out project gets no hook output and no child processes. The first three switches silence
the hooks; the opt-out line also tells the core skill not to apply the Standard, while the other two
leave the skills in use. `enabledPlugins` set to `false` turns off the whole plugin. The plugin treats adding the opt-out line or `"disabled": true` as a protected change: if
Claude tries it, you are asked first.

## FAQ

**Does this send my code anywhere?** The plugin does not. Its hooks and the project tool run
locally, make no network calls and collect no telemetry. They run your project's own tools
(formatters, ESLint, your `check:fast` script), which behave as they always do, including any
network access your scripts make. Hook output that goes to Claude (the SessionStart summary, lint
findings, a failing check) becomes part of the conversation, which Claude Code sends to the model
under Anthropic's terms and your account's settings, as with any other context. The
`new-project` skill runs the framework generators, which download packages, only after you approve
the exact commands. The companion plugins that involve third-party services are installed only when you tick them in
adopt; the [FAQ](docs/faq.md#does-this-send-my-code-anywhere) lists every endpoint they can reach
and the switches that turn each one off.

**Is anything enforced today?** In a Laravel app, yes; in Next.js and Expo code, not yet. Six
rules are GUARDED by the plugin's hooks in every project. In a Laravel app `adopt` installs the
kit's first gates: seventeen Laravel rules, the manifest and allowlist checks and the CI
dependency audit, as Pest tests, PHPStan rules, project-tool checks and CI workflow steps that
fail `composer check`, the Stop gate and CI. The other gates arrive track by track in 0.x
releases ([ROADMAP](ROADMAP.md)).

**Does it work on Windows?** It is built for it: hooks run `node` directly with no shell, and the
hook test suite runs on Linux, macOS and Windows in CI. An end-to-end run inside Claude Code on
Windows has not been recorded yet.

More in the [FAQ](docs/faq.md) and the [comparison with other approaches](docs/comparison.md).

## Documentation

- [Getting started](docs/getting-started.md) · [Adopting](docs/adopting.md) ·
  [Configuration](docs/configuration.md) ·
  [Upgrading](docs/upgrading.md) · [How enforcement works](docs/enforcement.md)
- Tracks: [Laravel](docs/tracks/laravel.md) · [Web](docs/tracks/web.md) ·
  [Mobile](docs/tracks/mobile.md) · [Internationalization and RTL](docs/i18n-rtl.md)
- [Security model](docs/security.md) · [FAQ](docs/faq.md) · [Comparison](docs/comparison.md) ·
  [Rules](docs/rules/README.md) · [Decisions](docs/decisions/README.md) · [Roadmap](ROADMAP.md)

## Contributing, security and license

- [Contributing](CONTRIBUTING.md): the branch model, local checks, and how a rule is proposed and
  promoted.
- [Security policy](SECURITY.md): report vulnerabilities privately, never in a public issue.
- [Code of conduct](CODE_OF_CONDUCT.md) (Contributor Covenant 3.0) and
  [governance](GOVERNANCE.md).
- License: [MIT](LICENSE).

## Author

Qusai Abdullah · GitHub [@o6b7](https://github.com/o6b7) ·
[LinkedIn](https://www.linkedin.com/in/qusaiabdullah/) ·
[qusaii.abdullah@gmail.com](mailto:qusaii.abdullah@gmail.com)
