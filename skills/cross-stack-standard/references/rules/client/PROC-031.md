<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-031

**Name the disabled rules in every ESLint directive and fail unused directives.**

A config check resolves the ESLint configuration for a sample file on each JavaScript track and fails unless @eslint-community/eslint-comments/no-unlimited-disable is at error and linterOptions.reportUnusedDisableDirectives is "error", so a directive names its rules and a stale one fails lint.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-eslint-config` / `disable-directives` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-031/` |
| Adoption | Nothing needed: adopt removes unused directives with eslint --fix and records existing unlimited disables as ESLint bulk suppressions, which PROC-015 keeps shrink-only. |

Known evasions:

- a later config object that turns either setting off for files outside the sample files the check resolves

Back to [Web and mobile rules](../client.md).
