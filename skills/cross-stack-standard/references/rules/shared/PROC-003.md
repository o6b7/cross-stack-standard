<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-003

**Install each declared track and module as a complete unit, and leave no substrate of the others.**

doctor checks, for every declared track and module, the version's list of required gate files, plumbing, registrations, tests and path-scoped rule files, and reports substrate left behind by a module that is switched off.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `units-complete` |
| Tier | 1 — invariant 7: The project is declared and green |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `tracks`, `modules` |
| Decision | [ADR 0010](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0010-opt-in-modules.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-003/` |
| Adoption | Nothing needed: adopt installs each declared track and module as a unit; doctor reports leftovers of an undeclared module for removal. |

Known evasions:

- a required file present but hollowed out
- a registration present but unreachable at run time

Back to [Shared rules](../shared.md).
