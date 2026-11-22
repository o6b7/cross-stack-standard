<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-019

**Keep a numbered ADR log in the configured decisions directory in a Tier-2 project.**

When the manifest declares tier 2, the configured decisions directory exists and every record in it parses as MADR with a number, a status and a date.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `adr-log` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `rules.PROC-019.dir` (planned) |
| Decision | [ADR 0001](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0001-record-architecture-decisions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-019/` |
| Adoption | Nothing needed: adopt creates the decisions directory with a first record when tier 2 is declared. |

Known evasions:

- decisions made without a record
- a record that parses but states no real alternatives

Back to [Shared rules](../shared.md).
