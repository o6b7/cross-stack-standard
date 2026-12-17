<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-022

**Pass the fast gate before an agent session ends.**

When an agent finishes a turn, the project's fast check runs within a time budget, and a failure blocks the stop with the failing command and the end of its output.

| Property | Value |
| --- | --- |
| Enforcement | GUARDED |
| Target enforcement | GUARDED |
| Gate | hook: `Stop` |
| Tier | 1 — invariant 7: The project is declared and green |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `hooks.stop.enabled`, `hooks.stop.budgetSeconds`, `hooks.stop.command` |
| Decision | [ADR 0020](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0020-feedback-hooks.md) |
| Since | 0.1.0 |
| Violation fixture | `test/fixtures/shared/violations/PROC-022/` |
| Adoption | Baseline: adopt makes check:fast green through shrink-only baselines and dated allowlist entries before the Stop gate runs, and a project that cannot yet sets hooks.stop.enabled to false. |

Known evasions:

- the stop gate is turned off in the project config or with CROSS_STACK_STANDARD_STOP_GATE=0
- a check that runs past the time budget fails open
- a stop goes through when nothing changed since the gate last blocked one: silently while Claude continues after the block, with a notice on a later turn
- a project without a manifest or a check:fast script is skipped
- a script whose tool (npm, Composer or PHP) is not installed is skipped with a notice
- the project opts out or switches the hooks off (the opt-out line, "disabled": true in the manifest, CROSS_STACK_STANDARD_DISABLE, or the plugin disabled in Claude Code settings), or Node.js is missing, so no hook runs

Back to [Shared rules](../shared.md).
