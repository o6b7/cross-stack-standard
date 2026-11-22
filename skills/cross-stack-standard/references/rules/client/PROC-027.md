<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-027

**Never let the dependency-cruiser known-violations baseline grow.**

The committed dependency-cruiser known-violations file gains no entry compared with the base branch in pull-request CI, and every depcruise invocation in the check scripts reads that file through --ignore-known, so a fixed violation stays fixed and a new one cannot be recorded as known.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-baselines` / `depcruise` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-027/` |
| Adoption | Baseline: adopt writes the current violations to the known-violations file, which becomes the starting point that can only shrink. |

Known evasions:

- a change pushed without a pull request, where no base-branch comparison runs
- dependency-cruiser run outside the checked scripts with another known-violations file

Back to [Web and mobile rules](../client.md).
