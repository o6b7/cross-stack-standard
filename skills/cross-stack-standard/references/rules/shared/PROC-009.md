<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-009

**Land each new runtime dependency with an ADR that names the alternatives considered.**

Each package added to the production dependencies of a package.json or composer.json, compared with the base branch, is named in a decision record added or changed in the same change, and that record lists the alternatives considered.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-new-deps-adr` |
| Tier | 1 — invariant 1: Stack-first |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `rules.PROC-019.dir` (planned) |
| Decision | [ADR 0006](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0006-stack-first.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-009/` |
| Adoption | Nothing needed: only dependencies added after adoption are checked, because the check compares with the base branch. |

Known evasions:

- a boilerplate decision record that names no real alternatives
- code vendored into the repository instead of added as a dependency
- runtime code importing a package declared only as a development dependency

Back to [Shared rules](../shared.md).
