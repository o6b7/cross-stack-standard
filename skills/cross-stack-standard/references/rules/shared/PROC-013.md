<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-013

**Ask the user before an agent edits gate files, baselines, allowlists or CI workflows.**

Before an agent edits a gate configuration, baseline, allowlist or CI workflow, or adds the opt-out line, the PreToolUse hook asks the user, and the edit goes ahead only with that approval; shell commands that bypass a gate are PROC-026's.

| Property | Value |
| --- | --- |
| Enforcement | GUARDED |
| Target enforcement | GUARDED |
| Gate | hook: `PreToolUse` / `Edit` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `hooks.preToolUse.protect`, `hooks.preToolUse.protectCommands` |
| Decision | [ADR 0021](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0021-gate-file-protection.md) |
| Since | 0.1.0 |
| Violation fixture | `test/fixtures/shared/violations/PROC-013/` |
| Adoption | Nothing needed: adopt also writes permissions.ask rules for gate configurations and permissions.deny rules for baselines and allowlists into .claude/settings.json, which hold in every permission mode. |

Known evasions:

- a write through a tool, generated script or indirect command the matcher does not recognise
- the bypassPermissions mode skips the ask decision
- the project opts out or switches the hooks off (the opt-out line, "disabled": true in the manifest, CROSS_STACK_STANDARD_DISABLE, or the plugin disabled in Claude Code settings), or Node.js is missing, so no hook runs

Back to [Shared rules](../shared.md).
