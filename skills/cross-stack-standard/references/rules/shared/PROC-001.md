<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-001

**Declare tracks, tier and modules in a schema-valid manifest that covers every detected stack.**

The project records its tracks, tier, modules and locales in .cross-stack/standard.json, which validates against the published schema and names a track root under trackRoots for every Laravel, web or mobile manifest in the repository.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | FORCED |
| Gate | planned — script: `check-standard-config` / `schema` |
| Tier | 1 — invariant 7: The project is declared and green |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `trackRoots.<track>` (planned) |
| Decision | [ADR 0023](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0023-adopter-manifest-and-upgrade.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-001/` |
| Adoption | Nothing needed: adopt writes the manifest with a track root for every detected manifest, so the check passes from the first run. |

Back to [Shared rules](../shared.md).
