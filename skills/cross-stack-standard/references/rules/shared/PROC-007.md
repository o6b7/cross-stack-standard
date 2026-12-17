<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-007

**Install at most one library per concern, test runners included.**

Each concern (state, server state, forms, validation, HTTP, dates, styling, unit tests, end-to-end tests) has one installed library unless a declared migration names the winner and the deprecated loser, and the Standard's own gate tooling is exempt.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-competing-deps` |
| Tier | 1 — invariant 1: Stack-first |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `stack.competingGroups`, `stack.<concern>.deprecated` |
| Decision | [ADR 0006](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0006-stack-first.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-007/` |
| Adoption | Baseline: existing competing pairs are declared as a migration with a winner and a deprecated loser, which PROC-008 then confines, and the Standard's own enforcement tools are pre-exempted. |

Known evasions:

- a library outside the curated concern catalogue
- a vendored copy or a hand-written equivalent of a second library
- a tool run through npx or a global install with no manifest entry

Back to [Shared rules](../shared.md).
