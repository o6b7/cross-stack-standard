<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-016

**Describe the reason in every ESLint disable directive.**

Every eslint-disable, eslint-disable-line and eslint-disable-next-line comment ends with a -- description giving its reason, so each inline exception explains itself in review.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | FORCED |
| Gate | planned — eslint: `@eslint-community/eslint-comments/require-description` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-016/` |
| Adoption | Baseline: existing directives without a description go into ESLint bulk suppressions, which PROC-015 keeps shrink-only. |

Back to [Web and mobile rules](../client.md).
