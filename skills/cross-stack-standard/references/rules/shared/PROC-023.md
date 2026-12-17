<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-023

**Extract convenience duplication at the third copy, and inline any one-caller abstraction.**

Convenience duplication is extracted only at its third copy, and an abstraction with a single caller, an Action included, is treated as a defect to inline.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | REVIEW |
| Gate | none (code review) |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0013](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0013-dry-policy.md) |
| Since | 0.1.0 |
| Adoption | Nothing needed: checked in review. |

Back to [Shared rules](../shared.md).
