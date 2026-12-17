<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-011

**Keep copied gate files equal to the adopted templates, except inside declared configuration regions.**

doctor hashes each kit-copied gate file, security plumbing included, outside its declared configuration regions and compares the hash and version header with the template manifest of the version recorded in .cross-stack/standard.json, so a locally weakened copy is reported.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | GUARDED |
| Gate | planned — script: `doctor` / `gate-integrity` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | `version` |
| Decision | [ADR 0023](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0023-adopter-manifest-and-upgrade.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/shared/violations/PROC-011/` |
| Adoption | Nothing needed: adopt records the adopted version, so only later edits outside the configuration regions are reported. |

Known evasions:

- a weakening made inside a declared configuration region
- an extra project config file the template manifest does not list that overrides a kit setting

Back to [Shared rules](../shared.md).
