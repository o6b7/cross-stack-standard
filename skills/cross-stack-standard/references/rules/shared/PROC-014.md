<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-014

**Give every allowlist entry a reason and an expiry date, and fail CI once the date has passed.**

Entries in .cross-stack/allowlists/ validate against a schema that requires a non-empty reason and an ISO expiry date no further ahead than allowlistMaxDays, and the check fails once an entry's expiry date has passed.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | FORCED |
| Gate | planned — script: `check-allowlists` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `allowlistsDir`, `allowlistMaxDays` |
| Decision | [ADR 0005](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0005-explicit-exceptions.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-014/` |
| Adoption | Allowlist: adopt writes an entry with a reason and an expiry date inside allowlistMaxDays for each existing exception that a gate without a native baseline reports. |

Back to [Shared rules](../shared.md).
