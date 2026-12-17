<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-010

**Keep business rules on the backend, and name and test the source of any deliberate client mirror.**

Business rules live on the server, client validation is user-experience feedback while the server decides validity, and a deliberate client mirror of a rule names its backend source and has a test that compares the two.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | REVIEW |
| Gate | none (code review) |
| Tier | 1 — invariant 2: Server authority |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0012](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0012-backend-authority.md) |
| Since | 0.1.0 |
| Adoption | Nothing needed: checked in review. |

Back to [Shared rules](../shared.md).
