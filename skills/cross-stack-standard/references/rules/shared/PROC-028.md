<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-028

**Ask in the pull request template for the rule IDs a change follows and the real check output.**

A doctor check requires the repository's pull request template to hold a section for the rule IDs or ADRs a change follows, a section for pasting the real output of the project's check and a checkbox confirming that the output is real and current.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `pr-template` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0094](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0094-developer-workflow-templates.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-028/` |
| Adoption | Nothing needed: adopt copies the kit template, or merges the sections into an existing pull request template. |

Known evasions:

- the sections are left empty or filled with output no real run produced
- a pull request opened through the API or a CLI without the template body

Back to [Shared rules](../shared.md).
