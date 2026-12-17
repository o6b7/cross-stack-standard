<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-008

**Import a deprecated library only inside its declared legacy paths, so new code uses the winner.**

In web and mobile source, a static, dynamic, require or export-from import of a package declared deprecated for a concern is reported outside that concern's declared legacy paths, so the migration to the winner only moves forward.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — eslint: `cross-stack/module-boundary` / `deprecated-library` |
| Tier | 1 — invariant 1: Stack-first |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `stack.<concern>.deprecated`, `stack.<concern>.legacyPaths` (planned) |
| Decision | [ADR 0007](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0007-one-mechanism-per-concern.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-008/` |
| Adoption | Baseline: the deprecated library's current import sites are declared as its legacy paths, so only new imports fail. |

Known evasions:

- a module inside the declared legacy paths that re-exports the deprecated library to new code

Back to [Web and mobile rules](../client.md).
