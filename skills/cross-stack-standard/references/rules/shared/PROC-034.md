<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-034

**Never let the jscpd duplication baseline grow.**

The committed jscpd baseline gains no clone compared with the base branch in pull-request CI, every jscpd invocation in the check scripts reads that baseline, and the sanctioned baseline:update script fails on growth, so recorded duplication only shrinks.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-baselines` / `jscpd` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0092](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0092-dead-code-and-duplication-gates.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-034/` |
| Adoption | Baseline: adopt records the existing clones in the committed baseline, which becomes the starting point that can only shrink. |

Known evasions:

- a change pushed without a pull request, where no base-branch comparison runs
- jscpd run outside the checked scripts with another --baseline file

Back to [Shared rules](../shared.md).
