<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-002

**Declare Tier 2 when at least two tier triggers hold, or record why it is declined.**

When at least two of the declared tier triggers hold (multi-tenant, more than one developer, long-lived; multi-tenant is implied by the tenancy module), the manifest declares tier 2 or references, under decisions, the project decision record that gives the reason for staying at tier 1.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-standard-config` / `tier-triggers` |
| Tier | 1 — invariant 7: The project is declared and green |
| Module | core |
| Profiles | n/a |
| Enabled by default | no (opt-in) |
| Configurable | `rules.PROC-002.enabled` (planned), `rules.PROC-002.triggers` (planned), `decisions.<name>` (planned) |
| Decision | [ADR 0008](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0008-tiers-and-invariants.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-002/` |
| Adoption | Opt-in: a project that turns it on with rules.PROC-002.enabled declares its triggers, then records tier 2 or the decision record that declines it. |

Known evasions:

- tier triggers declared falsely in the manifest
- a boilerplate decline reason

Back to [Shared rules](../shared.md).
