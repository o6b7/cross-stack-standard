<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# PROC-032

**Keep ESLint, TypeScript, @types/node and Node inside the Standard's supported ranges.**

The kit's doctor check, run in each JavaScript track's check chain, reads the resolved eslint, typescript and @types/node versions and the engines field and fails outside the supported ranges, such as TypeScript 7 or later, under which typed lint rules and dependency-cruiser stop checking without failing.

| Property | Value |
| --- | --- |
| Enforcement | REVIEW |
| Target enforcement | FORCED |
| Gate | planned — script: `doctor` / `toolchain-pins` |
| Tier | 1 — invariant 8: Gates are never weakened |
| Module | core |
| Profiles | n/a |
| Enabled by default | yes |
| Configurable | — |
| Decision | [ADR 0059](https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0059-javascript-toolchain-pins.md) |
| Since | 0.1.0 |
| Violation fixture | planned — `test/fixtures/client/violations/PROC-032/` |
| Adoption | Fix first: a project outside the ranges pins the supported versions, which adopt proposes, before the check is enabled. |

Back to [Web and mobile rules](../client.md).
