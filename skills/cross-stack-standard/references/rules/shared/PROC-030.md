<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-030

**Report lint errors in a file back to the agent right after it edits the file.**

After an agent edits or writes a file, the installed formatter formats it and file-scoped ESLint runs from the track root within a time budget. Errors on the lines the edit wrote, and parse errors anywhere, go back to the agent as file:line rule message lines while the file is in context; errors on other lines and warnings go back as one line that does not block.

| Property | Value |
| --- | --- |
| Enforcement | GUARDED |
| Target enforcement | GUARDED |
| Gate | hook: `PostToolUse` / `Edit` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `hooks.postToolUse.budgetSeconds`, `hooks.postToolUse.phpstan` |
| Decision | [ADR 0020](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0020-feedback-hooks.md) |
| Since | 0.1.0 |
| Violation fixture | `test/fixtures/shared/violations/PROC-030/` |
| Adoption | Nothing needed: adopt writes the manifest the hooks require before they run a project's own tools; the hook only reports, and a project without a formatter or ESLint installed is skipped. |

Known evasions:

- the hook cannot undo or block the edit, so reported errors remain until the agent fixes them or the Stop gate runs
- a project without .cross-stack/standard.json gets no lint feedback, because the hooks run a project's own tools only once it is adopted
- a formatter or linter that is not installed is skipped silently
- a linter that crashes or rejects its configuration leaves a notice for the user instead of feedback
- a run past the time budget fails open
- an error the edit causes on a line it did not write, such as an import it left unused, is reported in the line that does not block
- a file changed through a shell command rather than an edit tool is not checked
- PHP files get lint feedback only when hooks.postToolUse.phpstan is true
- the project opts out or switches the hooks off (the opt-out line, "disabled": true in the manifest, CROSS_STACK_STANDARD_DISABLE, or the plugin disabled in Claude Code settings), or Node.js is missing, so no hook runs

Back to [Shared rules](../shared.md).
