<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-025

**Allow inline ESLint exceptions only as eslint-disable-next-line comments.**

The eslint-comments no-use rule allows only eslint-disable-next-line directives, so file-wide, block and same-line disables and inline rule configuration fail lint; PROC-031 covers naming the disabled rules and unused directives.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | FORCED |
| Gate | planned — eslint: `@eslint-community/eslint-comments/no-use` / `eslint-disable-next-line` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-025/` |
| Adoption | Baseline: existing block and same-line disables go into ESLint bulk suppressions, which PROC-015 keeps shrink-only. |

Back to [Web and mobile rules](../client.md).
