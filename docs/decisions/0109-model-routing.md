---
status: accepted
gates: none
date: 2026-11-12
decision-makers: Qusai Abdullah
---

# Model routing: cheap defaults for subagents, judgment on the session model

## Context and Problem Statement

An agent session under the Standard spends most of its tokens reading: searching for callers,
listing files, triaging logs and test output, and repeating the same edit across many files. That
work needs little judgment, yet it runs on the session's model, usually the most capable and most
expensive one.

Claude Code's built-in Explore subagent, which sessions use for search sweeps, runs on the main
conversation's model (`model: inherit`). A sweep started from an Opus session is billed at Opus
prices. A plugin cannot set environment variables or `availableModels`, so it cannot change the
default subagent model through `CLAUDE_CODE_SUBAGENT_MODEL`.

How should the Standard send mechanical and read-heavy work to cheaper models by default, without
lowering the quality of the work that needs judgment?

## Decision Drivers

- Make the cheap path the default, not a habit the agent has to remember.
- Never override an explicit choice: a call that names a model keeps it.
- Keep design, security, tenancy, review and the self-check (PROC-021) on the session's model.
- Count the start cost of a subagent: delegating a single command costs more than running it.
- Add no permission decision: the plugin's hooks never approve a tool call.
- Keep the always-on context cost small ([ADR 0022](0022-context-budget.md)).

## Considered Options

- Guidance only: a working-procedure step and a Haiku agent; the agent decides when to delegate.
- A PreToolUse hook that sets a default model on subagent calls that name none, plus guidance and
  one Haiku agent for mechanical edits.
- Aggressive defaults: the hook also moves every `general-purpose` subagent to Haiku or Sonnet.
- A registry rule (`PROC-`) that requires delegation.

## Decision Outcome

Chosen option: the hook with guidance and one agent. The cheap default is applied by the
harness, explicit choices win, and the routine `general-purpose` subagent keeps the session's
model unless the project opts it in.

This is a plugin feature, not a rule. Skipping delegation leaves no defect in a project that a
gate could check, so a rule ID would only mark normal sessions as violations.

### The routing ladder

| Tier | Runs on       | Work                                                                                                        |
| ---- | ------------- | ----------------------------------------------------------------------------------------------------------- |
| 0    | No model      | Deterministic work: one `git mv`, a scripted bulk rename, the stack's refactor tool, the formatter hook.    |
| 1    | Haiku         | Read-heavy sweeps with a short answer (Explore); exact-spec bulk edits (`cross-stack-standard:mechanic`).   |
| 2    | Sonnet        | Routine work in an established pattern: a `general-purpose` subagent with `model: "sonnet"`. Guidance only. |
| 3    | Session model | Planning, unknown territory, security, tenancy, review and the self-check.                                  |

The plugin skill's `references/model-routing.md` states when delegation pays (the work reads a lot
and the answer is short), when to do the work inline, and when to escalate a Haiku result.

### The hook

PreToolUse gets a matcher for the Agent tool. In a project with a manifest, when a call names no
`model`, is not a fork, and its subagent type is listed in `hooks.preToolUse.agentModels`, the
hook returns the call's whole input with `model` set as `updatedInput`, plus one line of context
naming the model. It answers no permission decision, so the normal permission flow stays in
charge. A call without `subagent_type` counts as `general-purpose`. A project without a manifest
keeps Claude Code's defaults: a plugin installed at user scope must not change subagents in
repositories that never adopted the Standard.

The setting defaults to `{"Explore": "haiku"}`. Its values are the aliases the Agent tool accepts
(`haiku`, `sonnet`, `opus`, `fable`). A project's map replaces the default, and `{}` turns it off.
The model is set on the call, so it takes precedence over a `model` in the subagent's own
definition; a project lists only the types whose model it means to set.

In auto mode, Claude Code can deny a call whose input a hook changed after the classifier
reviewed it; only shell and file tools are exempt. There the hook leaves the call unchanged and
its context line asks Claude to name the model in its next calls. A call that names it is left
alone, so the line stops once Claude follows it.

Nothing is protected by this hook, so it fails open. Once the hook input has been read, the entry
point's fail-closed answer for PreToolUse (`ask`) does not apply to Agent calls: an error, a
missing module or the watchdog leaves the call unchanged with a notice. Before the input is read
the tool is unknown, and the run still asks.

### The mechanic agent

The plugin ships `agents/mechanic.md` with `model: haiku` and the tools Read, Grep, Glob, Edit
and Bash (no Write, so it edits rather than rewrites files). It applies a fully specified change
(a rename mapping, a moved import path, one literal edit across listed files), renames with
`git mv`, leaves doubtful matches alone, stops at any refused or asked tool call, and reports
changed files, skipped matches and problems. The calling session reviews the diff and runs the
checks. The gate-file protections of PROC-013 and PROC-026 apply to its tool calls as to any
other.

No separate search agent ships: Explore on Haiku covers searches without another always-on agent
description.

## Consequences

- Good, because search sweeps run on Haiku by default with no change to how sessions call Explore.
- Good, because an explicit `model` argument always wins, so a session can escalate a sweep whose
  answer matters.
- Good, because the hook adds no permission decision and fails open.
- Good, because the always-on cost is one agent description; the hook's context line appears only
  when it changes a call.
- Bad, because Haiku can miss matches a stronger model would find. The reference names the
  escalation cases (security, tenancy, exhaustive sweeps), but a session can still trust a thin
  result.
- Bad, because a subagent's start cost is paid on every call, so delegating small lookups costs
  more than it saves. The guidance relies on the agent judging the size of the work.
- Bad, because in auto mode the default depends on Claude naming the model after the hook's
  first reminder.
- Neutral, because the routing depends on Claude Code's Agent tool contract (the `model` aliases,
  `updatedInput` without a decision). A change there is caught by the hook tests and the verified
  facts in `docs/maintainers/verified-versions.md`.

## Confirmation

- `test/hooks/agent-models.test.mjs` runs the entry point with Agent inputs: the default is set on
  Explore with every input field kept and no permission decision; explicit models, forks and
  unlisted types are left alone; `{}`, a custom map and invalid values behave as described; a
  project without a manifest and an opted-out project are silent; auto mode gets only the
  reminder; and failures fail open.
- `test/hooks/entry.test.mjs` pins the Agent matcher and checks that an Agent call's failure does
  not ask, while other PreToolUse failures still do.
- `test/scripts/plugin/agents.test.mjs` checks every plugin agent's frontmatter: a model is set and
  no key that Claude Code ignores for plugin agents is used.
- A live session with the plugin loaded reports the resolved subagent model on the Agent result.

## More Information

- [Claude Code: subagents, choosing a model](https://code.claude.com/docs/en/sub-agents)
- [Claude Code: hooks, PreToolUse decision control](https://code.claude.com/docs/en/hooks)
- [Claude Code: managing costs](https://code.claude.com/docs/en/costs)
- Extends the working procedure in [0014](0014-working-procedure.md) and the context budget in
  [0022](0022-context-budget.md).
