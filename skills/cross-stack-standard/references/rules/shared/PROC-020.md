<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-020

**Name in each pull request the rule IDs or ADRs its change follows.**

The pull request body cites at least one rule ID that exists in the registry or one decision record of the project, so reviewers can check the change against what it claims to follow.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-pr-cites-rule` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | no (opt-in) |
| Configurable | `rules.PROC-020.enabled` (planned) |
| Decision | [ADR 0014](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0014-working-procedure.md) |
| Since | 1.0.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-020/` |
| Adoption | Opt-in: a team turns it on through rules.PROC-020.enabled once its pull request template asks for rule IDs. |

Known evasions:

- citing a rule or decision record unrelated to the change
- a change merged without a pull request

Back to [Shared rules](../shared.md).
