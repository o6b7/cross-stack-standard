# Model routing

Run each piece of work on the cheapest model that can do it well. Mechanical and read-heavy work
goes to a script or to Haiku. Judgment stays on the session's model. The PreToolUse hook makes the
cheap default automatic for Explore subagents ([ADR 0109][0109]).

## The ladder

| Tier | Runs on       | Work                                                                                                                                                                                                                               |
| ---- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0    | No model      | Deterministic work: one rename is one inline `git mv`; a bulk rename with a clean mapping is a script, or the stack's installed refactor tool or language-server rename (stack-first); formatting is done by the PostToolUse hook. |
| 1    | Haiku         | Read-heavy sweeps whose answer is short: an Explore subagent for "where is X used", inventories, log and test-output triage. Mechanical edits from an exact spec: the `cross-stack-standard:mechanic` agent.                       |
| 2    | Sonnet        | Routine work inside an established pattern: a `general-purpose` subagent with `model: "sonnet"`, briefed with the sibling file to copy and the rule IDs it follows, and told to use the cross-stack-standard skill.                |
| 3    | Session model | Planning, architecture, unknown territory (procedure step 2), security, tenancy, review, and the self-check before claiming done (PROC-021).                                                                                       |

## When delegation pays

A subagent starts fresh: its own system prompt, tool definitions and, except for Explore and
Plan, the project's `CLAUDE.md`. That start costs tokens whatever model runs it. Delegation pays
when the work reads a lot and the answer is short, because the reading is billed at the cheaper
model and only the summary enters the session's context.

- **Do it inline:** a handful of tool calls, a lookup whose target you already know (one Grep, one
  file), a single `git mv`, or anything that needs the conversation's context.
- **Delegate:** a sweep across many files or tracks, a large log or test output to triage, or the
  same edit in many files.

## Escalate when the answer matters

An Agent call that names its own `model` keeps it; the hook only fills in a missing one. Pass
`model: "sonnet"` or `"opus"` to Explore, or do the search inline, when:

- a Haiku result is thin, inconsistent or contradicts what you already know;
- the result feeds a security, tenancy or authorization decision;
- the sweep must be exhaustive, for example before a cross-track rename or a deletion.

A subagent's report is not proof. Before claiming done, re-read the whole diff yourself and run
the checks (PROC-021).

## Briefing the mechanic

The mechanic agent applies a change it is given and makes no decisions. A brief names:

1. the exact mapping or edit, for example `src/lib/fetcher.ts` → `src/lib/http-client.ts`, and
   the import specifier `@/lib/fetcher` → `@/lib/http-client`;
2. the scope, as paths or globs, and what is out of scope (tests, fixtures, documentation);
3. what to do with a doubtful match: leave it and report it.

It renames with `git mv`, edits only matches the brief covers, and stops at any tool call that is
refused or needs confirmation: gate files stay protected inside a subagent (PROC-013, PROC-026).
It reports changed files, skipped matches and problems. Review the diff and run the checks
yourself.

## The hook

Before a subagent starts (PreToolUse, matcher `Agent`), in a project with a
`.cross-stack/standard.json` manifest, a call that names no model gets the project's default for
its subagent type, and Claude gets one line naming it. The hook never answers a permission
decision, never changes a call that names a model, and leaves forks alone, because a fork always
runs on the parent's model. It fails open. A project without a manifest keeps Claude Code's own
defaults.

In auto mode, Claude Code can deny a call whose input a hook changed after the classifier reviewed
it, so there the hook leaves the call unchanged and its line asks you to name the model. Do so:
pass `model: "haiku"` in Explore calls yourself.

The defaults live in `hooks.preToolUse.agentModels`:

```json
{ "hooks": { "preToolUse": { "agentModels": { "Explore": "haiku" } } } }
```

The values are the Agent tool's aliases: `haiku`, `sonnet`, `opus` and `fable`. A project's map
replaces the default; `{}` turns it off; `"general-purpose": "sonnet"` opts every
general-purpose subagent into Sonnet. A call without `subagent_type` counts as `general-purpose`.
The listed model is set on the call, so it also takes precedence over a `model` in the subagent's
own definition: list only types whose model the project means to set.

## Decision records

- [ADR 0109][0109]: Model routing: cheap defaults for subagents, judgment on the session model

[0109]: https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/0109-model-routing.md
