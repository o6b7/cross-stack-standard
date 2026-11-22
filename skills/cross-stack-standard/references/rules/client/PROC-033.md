<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-033

**Run dependency-cruiser only through the kit wrapper that fails when nothing was cruised.**

The kit's check-depcruise wrapper runs dependency-cruiser with JSON output and fails when summary.totalCruised is 0 or summary.error is above 0, because an unsupported TypeScript version or a wrong path makes dependency-cruiser pass silently and its exit status wraps at 256.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-depcruise` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0059](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0059-javascript-toolchain-pins.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-033/` |
| Adoption | Nothing needed: adopt points the boundaries member of each JavaScript check chain at the wrapper. |

Known evasions:

- a check member that calls depcruise directly instead of through the wrapper

Back to [Web and mobile rules](../client.md).
