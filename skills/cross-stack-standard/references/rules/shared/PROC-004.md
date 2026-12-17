<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-004

**Enable the Standard's plugin in the repository's committed .claude/settings.json.**

The committed .claude/settings.json lists the Standard's marketplace in extraKnownMarketplaces and sets the plugin to true in enabledPlugins, so every contributor's session loads the same skills and hooks.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `plugin-enabled` |
| Tier | 2 |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0015](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0015-plugin-distribution.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-004/` |
| Adoption | Nothing needed: adopt merges the two entries into an existing .claude/settings.json without touching its other keys. |

Known evasions:

- the committed value is overridden to false in settings.local.json or user settings
- managed settings disable the plugin for the machine

Back to [Shared rules](../shared.md).
