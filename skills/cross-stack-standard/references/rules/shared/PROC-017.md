<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-017

**Trust a gate only after seeing it fail on a minimal violation and pass on clean code.**

A gate is trusted only after it has been seen failing on a minimal violation and passing on clean code, and a new or changed gate is shown failing before any change relies on it.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | REVIEW |
| Gate | none (code review) |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0004](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0004-fail-then-pass.md) |
| Since | 0.1.0 |
| Adoption | Nothing needed: checked in review. |

Back to [Shared rules](../shared.md).
