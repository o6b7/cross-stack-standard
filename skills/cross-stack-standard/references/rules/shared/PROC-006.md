<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-006

**Prefer the installed library's idiomatic API, then its escape hatch, and explain hand-written code.**

For each concern the installed library's idiomatic API comes first and its documented escape hatch second, hand-written code carries a comment naming what the library could not express, and an outdated version is upgraded instead of worked around.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | REVIEW |
| Gate | none (code review) |
| Tier | 1 — invariant 1: Stack-first |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0006](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0006-stack-first.md) |
| Since | 0.1.0 |
| Adoption | Nothing needed: checked in review. |

Back to [Shared rules](../shared.md).
