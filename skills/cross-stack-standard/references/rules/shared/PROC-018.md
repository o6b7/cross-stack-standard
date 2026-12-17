<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-018

**Keep every enabled gate with a shipped probe failing on that probe after adopting or upgrading.**

doctor --probe copies each enabled rule's shipped violation probe, generated from a subset of the rule fixtures, into a scratch copy of the project, runs the rule's gate and requires a failure that names the rule, so a probed gate that was wired wrongly or silently disabled is found.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — ci: `doctor-probe` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0004](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0004-fail-then-pass.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-018/` |
| Adoption | Nothing needed: the probes run in the upgrade skill and a scheduled workflow, never as a required check on every pull request. |

Known evasions:

- project ignore globs that exclude real code but not the probe location
- the scheduled workflow is disabled or stops running, so probes run only when upgrading

Back to [Shared rules](../shared.md).
