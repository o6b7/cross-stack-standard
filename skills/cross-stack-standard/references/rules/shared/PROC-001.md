<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-001

**Declare tracks, tier and modules in a schema-valid manifest that covers every detected stack.**

The project records its tracks, tier, modules and locales in .cross-stack/standard.json, which check-standard-config validates against the published schema; it requires a track root under trackRoots for every Laravel, web or mobile manifest its search finds, and fails when that search stops early.

| Property | Value |
| --- | --- |
| Enforcement | GUARDED |
| Target enforcement | GUARDED |
| Gate | script: `check-standard-config` / `schema` |
| Tier | 1 — invariant 7: The project is declared and green |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `trackRoots.laravel`, `trackRoots.web`, `trackRoots.mobile` |
| Decision | [ADR 0023](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0023-adopter-manifest-and-upgrade.md) |
| Since | 0.1.0 |
| Violation fixture | `test/fixtures/shared/violations/PROC-001/` |
| Adoption | Nothing needed: adopt writes the manifest with a track root for every detected manifest, so the check passes from the first run. |

Known evasions:

- a Laravel, web or mobile manifest more than four directory levels below the project root, or under a dependency, build or dot directory, which the search skips

Back to [Shared rules](../shared.md).
