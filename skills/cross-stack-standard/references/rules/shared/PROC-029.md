<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-029

**Keep the managed CLAUDE.md block, with any imported AGENTS.md, under 200 lines.**

The block between the cross-stack-standard begin and end markers, together with any AGENTS.md that CLAUDE.md imports, stays under 200 lines, so the always-loaded context stays small and track detail lives in path-scoped rule files.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `context-budget` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0022](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0022-context-budget.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-029/` |
| Adoption | Nothing needed: adopt merges the block into existing CLAUDE.md and AGENTS.md files; a project whose AGENTS.md is long moves detail into path-scoped rule files. |

Known evasions:

- project text outside the managed block, or in other files that CLAUDE.md imports, is not counted
- CLAUDE.local.md and user-level memory files add always-loaded text the check cannot see

Back to [Shared rules](../shared.md).
