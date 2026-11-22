<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-005

**Record the stack table in the manifest, every concern filled and every named package installed.**

The manifest's stack section names the installed library for each configured concern, every named package resolves in the track's package.json or composer.json, and a concern marked none states how it is met instead.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-standard-config` / `stack-table` |
| Tier | 1 — invariant 1: Stack-first |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `stack.<concern>.use` (planned), `stack.<concern>.reason` (planned) |
| Decision | [ADR 0006](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0006-stack-first.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-005/` |
| Adoption | Nothing needed: adopt pre-fills the table from the installed manifests for the team to review. |

Known evasions:

- the table is accurate but new code ignores it
- a concern missing from the configured concern list

Back to [Shared rules](../shared.md).
