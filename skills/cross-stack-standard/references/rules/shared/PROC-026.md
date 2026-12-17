<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-026

**Ask the user before an agent runs a shell command that skips or weakens a gate.**

Before an agent runs a shell command that skips or weakens a gate, such as --no-verify, git commit -n, a lefthook-disabling variable, an audit or test-runner override, a baseline deleted or regenerated outside its baseline:update script, a write onto a protected file or an appended opt-out line, the user is asked and the command runs only with that approval.

| Property | Value |
| --- | --- |
| Enforcement | GUARDED |
| Target enforcement | GUARDED |
| Gate | hook: `PreToolUse` / `Bash` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `hooks.preToolUse.protectCommands` |
| Decision | [ADR 0021](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0021-gate-file-protection.md) |
| Since | 0.1.0 |
| Violation fixture | `test/fixtures/shared/violations/PROC-026/` |
| Adoption | Nothing needed: the sanctioned baseline:update scripts, which regenerate a baseline and fail when it grows, are not inspected, so routine baseline maintenance asks nothing. |

Known evasions:

- a command form the patterns do not recognise, such as one built inside a script file or passed through an alias
- the bypassPermissions mode skips the ask decision
- a command run in the developer's own terminal, outside Claude Code
- the project opts out or switches the hooks off (the opt-out line, "disabled": true in the manifest, CROSS_STACK_STANDARD_DISABLE, or the plugin disabled in Claude Code settings), or Node.js is missing, so no hook runs

Back to [Shared rules](../shared.md).
