<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->

# Shared rules

Rules that apply to every project, whatever its tracks: the project configuration, stack choices, exceptions, the agent hooks and CI.

50 rules: 1 FORCED, 8 GUARDED, 41 REVIEW; 27 awaiting promotion to a gated level. Target levels: 1 FORCED, 35 GUARDED, 14 REVIEW. Back to the [rule index](README.md).

One page per rule, `shared/<ID>.md`, holds its summary, gate, adoption note and known evasions.

| ID | Title | Tier | Enforcement | Target |
| --- | --- | --- | --- | --- |
| [SEC-026](shared/SEC-026.md) | Store attachment ids, never URLs, and serve private files through short-lived signed URLs | 2 | REVIEW | REVIEW |
| [SEC-061](shared/SEC-061.md) | Inject production secrets at runtime from the platform, never commit or bake them in | 1 | REVIEW | REVIEW |
| [SEC-062](shared/SEC-062.md) | Give quality jobs no secrets, so no build or test step can need a runtime secret | 1 | REVIEW | GUARDED |
| [SEC-063](shared/SEC-063.md) | Commit no secret: run a pinned secret scanner over every commit range in CI | 1 | REVIEW | GUARDED |
| [SEC-064](shared/SEC-064.md) | Keep env example files to keys and placeholders, never secret values | 1 | REVIEW | GUARDED |
| [SEC-065](shared/SEC-065.md) | Pin third-party tooling: actions to full commit SHAs, MCP servers and CLI tools to exact versions | 1 | REVIEW | GUARDED |
| [SEC-074](shared/SEC-074.md) | Ask before browser companions leave development hosts or run unsafe actions | 2 | GUARDED | GUARDED |
| [SEC-075](shared/SEC-075.md) | Ask before the Figma companion runs any tool that can change a Figma file | 2 | GUARDED | GUARDED |
| [I18N-010](shared/I18N-010.md) | Have a person write or review translations, never generate them just to satisfy parity | 2 | REVIEW | REVIEW |
| [I18N-032](shared/I18N-032.md) | Normalize locale digits in numeric input to the configured numbering system before submission | 2 | REVIEW | REVIEW |
| [I18N-041](shared/I18N-041.md) | Name in place any shortcut that is safe only while a locale cannot reach that screen | 2 | REVIEW | REVIEW |
| [UI-021](shared/UI-021.md) | Run impeccable's audit, critique and polish commands on UI changes before calling them done | 2 | REVIEW | REVIEW |
| [UI-022](shared/UI-022.md) | Install impeccable only from the pinned companion plugin, without its hooks | 2 | REVIEW | GUARDED |
| [PROC-001](shared/PROC-001.md) | Declare tracks, tier and modules in a schema-valid manifest that covers every detected stack | 1 | GUARDED | GUARDED |
| [PROC-002](shared/PROC-002.md) | Declare Tier 2 when at least two tier triggers hold, or record why it is declined | 1 | REVIEW | GUARDED |
| [PROC-003](shared/PROC-003.md) | Install each declared track and module as a complete unit, and leave no substrate of the others | 1 | REVIEW | GUARDED |
| [PROC-004](shared/PROC-004.md) | Enable the Standard's plugin in the repository's committed .claude/settings.json | 2 | REVIEW | GUARDED |
| [PROC-005](shared/PROC-005.md) | Record the stack table in the manifest, every concern filled and every named package installed | 2 | REVIEW | GUARDED |
| [PROC-006](shared/PROC-006.md) | Prefer the installed library's idiomatic API, then its escape hatch, and explain hand-written code | 1 | REVIEW | REVIEW |
| [PROC-007](shared/PROC-007.md) | Install at most one library per concern, test runners included | 1 | REVIEW | GUARDED |
| [PROC-009](shared/PROC-009.md) | Land each new runtime dependency with an ADR that names the alternatives considered | 2 | REVIEW | GUARDED |
| [PROC-010](shared/PROC-010.md) | Keep business rules on the backend, and name and test the source of any deliberate client mirror | 1 | REVIEW | REVIEW |
| [PROC-011](shared/PROC-011.md) | Keep copied gate files equal to the adopted templates, except inside declared configuration regions | 1 | REVIEW | GUARDED |
| [PROC-012](shared/PROC-012.md) | Never delete or weaken a gate to get green; fix the code, record a dated exception or a waiver | 1 | REVIEW | REVIEW |
| [PROC-013](shared/PROC-013.md) | Ask the user before an agent edits gate files, baselines, allowlists or CI workflows | 1 | GUARDED | GUARDED |
| [PROC-014](shared/PROC-014.md) | Give every allowlist entry a reason and an expiry date, and fail CI once the date has passed | 1 | FORCED | FORCED |
| [PROC-017](shared/PROC-017.md) | Trust a gate only after seeing it fail on a minimal violation and pass on clean code | 1 | REVIEW | REVIEW |
| [PROC-018](shared/PROC-018.md) | Keep every enabled gate with a shipped probe failing on that probe after adopting or upgrading | 1 | REVIEW | GUARDED |
| [PROC-019](shared/PROC-019.md) | Keep a numbered ADR log in the configured decisions directory in a Tier-2 project | 2 | REVIEW | GUARDED |
| [PROC-020](shared/PROC-020.md) | Name in each pull request the rule IDs or ADRs its change follows | 2 | REVIEW | GUARDED |
| [PROC-021](shared/PROC-021.md) | Before claiming done, re-read the diff, run the checks and report their real output verbatim | 1 | REVIEW | REVIEW |
| [PROC-022](shared/PROC-022.md) | Pass the fast gate before an agent session ends | 1 | GUARDED | GUARDED |
| [PROC-023](shared/PROC-023.md) | Extract convenience duplication at the third copy, and inline any one-caller abstraction | 2 | REVIEW | REVIEW |
| [PROC-024](shared/PROC-024.md) | Extract a duplicated business rule at its second copy, including one rendered on two surfaces | 2 | REVIEW | REVIEW |
| [PROC-026](shared/PROC-026.md) | Ask the user before an agent runs a shell command that skips or weakens a gate | 1 | GUARDED | GUARDED |
| [PROC-028](shared/PROC-028.md) | Ask in the pull request template for the rule IDs a change follows and the real check output | 2 | REVIEW | GUARDED |
| [PROC-029](shared/PROC-029.md) | Keep the managed CLAUDE.md block, with any imported AGENTS.md, under 200 lines | 2 | REVIEW | GUARDED |
| [PROC-030](shared/PROC-030.md) | Report lint errors in a file back to the agent right after it edits the file | 2 | GUARDED | GUARDED |
| [PROC-034](shared/PROC-034.md) | Never let the jscpd duplication baseline grow | 1 | REVIEW | GUARDED |
| [CI-006](shared/CI-006.md) | Regenerate the client API types from the exported contract in CI and fail on any diff | 1 | REVIEW | GUARDED |
| [CI-007](shared/CI-007.md) | Pin the backend's published OpenAPI artifact in a standalone client and fail CI on type drift | 1 | REVIEW | GUARDED |
| [CI-008](shared/CI-008.md) | Audit production dependencies for known vulnerabilities in every quality job | 1 | GUARDED | GUARDED |
| [CI-009](shared/CI-009.md) | Run every member of each track's check script as its own named CI step | 1 | REVIEW | GUARDED |
| [CI-011](shared/CI-011.md) | Make every build, deploy or release job depend on the quality job | 1 | REVIEW | GUARDED |
| [CI-012](shared/CI-012.md) | Reuse one quality workflow per track instead of copying its steps | 2 | REVIEW | GUARDED |
| [CI-013](shared/CI-013.md) | Protect the default branch and require the quality check before merge | 1 | REVIEW | REVIEW |
| [CI-014](shared/CI-014.md) | Assign a CODEOWNERS owner to every gate file, allowlist and workflow | 2 | REVIEW | GUARDED |
| [CI-015](shared/CI-015.md) | Run the secret scan, formatters and linters on staged files before each commit | 2 | REVIEW | GUARDED |
| [CI-016](shared/CI-016.md) | Check in CI that commit messages and pull request titles follow Conventional Commits | 2 | REVIEW | GUARDED |
| [CI-018](shared/CI-018.md) | Delay dependency releases, group framework updates without automerge and hold risky majors | 2 | REVIEW | GUARDED |
