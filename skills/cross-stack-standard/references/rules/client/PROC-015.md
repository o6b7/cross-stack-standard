<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-015

**Never let the ESLint bulk-suppressions file grow.**

No file and rule pair in the committed ESLint bulk-suppressions file gains suppressions and no new pair appears compared with the base branch in pull-request CI, and every lint script uses the committed suppressions file rather than --suppressions-location elsewhere, so recorded lint debt only shrinks.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `check-baselines` / `eslint-suppressions` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-015/` |
| Adoption | Baseline: adopt sets the kit rules to error before running eslint --suppress-all, so existing violations become the starting suppressions and no warning is left outside the baseline. |

Known evasions:

- a change pushed without a pull request, where no base-branch comparison runs
- ESLint run outside the checked scripts with another suppressions location

Back to [Web and mobile rules](../client.md).
