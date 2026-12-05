---
status: accepted
gates: partial
date: 2026-09-25
decision-makers: Qusai Abdullah
---

# Larastan levels with a shrink-only baseline

## Context and Problem Statement

Static analysis with Larastan (PHPStan for Laravel) only helps if its level is high enough to
matter, reachable for an existing codebase, and never lowered to make a build pass. PHPStan has
levels 0 to 10: level 6 reports missing type hints, level 7 partially wrong union types, level 8
calls on nullable values. A new project can start high; an existing one often has many findings
at the higher levels. PHPStan's baseline records known errors so that only new ones fail, but a
baseline that anyone can regenerate hides every new error the moment it is rewritten. A common
defect is a documented level that disagrees with the shipped configuration.

What level does the Standard require, and how is it kept from sliding?

## Decision Drivers

- New projects start strict; existing projects can adopt on day one.
- Known debt is visible and only ever shrinks.
- The configured level can be checked mechanically; documentation cannot drift from it.
- No green build by suppressing framework or skeleton code.

## Considered Options

- Level by project type, with a committed, shrink-only baseline and a config floor check
- One high level for every project, with whatever baseline that produces
- A low starting level with a documented ratchet and no baseline

## Decision Outcome

Chosen option: "Level by project type, with a committed, shrink-only baseline and a config floor
check", because it is strict where that is cheap, adoptable where it is not, and mechanically
checked in both cases.

- **Tools.** Larastan 3.12 with PHPStan 2.2.
- **Greenfield.** Level 8 over `app`, `database`, `routes` and `tests`. `config/` is left out: on
  the stock Laravel 13 skeleton with the API scaffolding it reports two errors from level 7 up,
  both in config files the skeleton provides, which a project would otherwise have to suppress.
- **Brownfield.** Level 6 plus `phpstan-baseline.neon`, generated with
  `vendor/bin/phpstan analyse --generate-baseline --allow-empty-baseline` and included from the
  configuration (without the flag, a clean project exits 1 instead of writing an empty baseline).
- **Strict reporting.** `reportUnmatchedIgnoredErrors: true`, so a baseline entry that no longer
  matches fails the run, and `reportIgnoresWithoutComments: true`, so every inline
  `@phpstan-ignore` carries a reason ([0005](0005-explicit-exceptions.md)). The floor check reads
  the effective, merged configuration, so a local override file cannot lower the level or turn
  these parameters off unnoticed.
- **Shrink-only.** The error count is the sum of the baseline's `count` entries (not the number of
  entries) plus inline ignores. CI compares it with the base branch and fails on growth. The
  sanctioned `baseline:update` script regenerates the baseline and fails if the count grew; other
  edits to the baseline are protected ([0021](0021-gate-file-protection.md)).
- **Upward cadence.** The level never drops. Raising it on a cadence (for example one level per
  quarter) is a GUARDED process rule, backed by a script that reports how many errors the next
  level would add.

### Consequences

- Good, because the shipped configuration, not prose, is the source of truth for the level.
- Good, because new code in an existing project is held to level 6 at once, and debt only shrinks.
- Good, because stale baseline entries fail the run, which forces the baseline to follow fixes.
- Bad, because a brownfield project stays at level 6 until someone schedules the next level.
- Bad, because fixing a baselined error also fails the run until the baseline is regenerated
  (PHPStan reports a count lower than recorded), so every fix includes a `baseline:update` run.

### Confirmation

> **Gates: partial.** The gates of BE-004 and BE-005 have shipped; the other rules this record governs stay
> REVIEW until theirs ship. A FORCED or GUARDED label below is the level a rule reaches when its
> gate ships with its fixtures ([0004](0004-fail-then-pass.md)); the
> [rule catalog](../rules/README.md) gives each rule's current label.

The shipped checks read the configuration as follows. `check-phpstan-config` reads the effective
parameters with `phpstan dump-parameters`, so a local `phpstan.neon` that overrides
`phpstan.neon.dist` is read too, and the floor is `rules.BE-004.minLevel` (8, or 6 for a project
adopted with a baseline). `check-baselines phpstan` counts the budget the same way at the base and at the
head: the baseline's counts, the other `ignoreErrors` entries of the configuration and of the files
it includes from the app, and the lines with an inline `@phpstan-ignore`. It compares with the
commit `--base` names, which CI sets to the base branch, and without it with the last commit, so
`composer check` and the Stop gate fail a budget grown in the working tree. An app with no PHPStan
configuration at the base starts its budget at the head, and so does a project whose base has no
manifest, so the pull request that adopts the Standard with a baseline passes, also in a project
that already ran PHPStan at a lower level.

The floor check fails when the effective level is below the floor for the project type, when
either report parameter is off, or when a required path is missing. The baseline growth check runs
in CI against the base branch. Both have violation fixtures ([0004](0004-fail-then-pass.md)). The
upward cadence is GUARDED: the script reports, and the team decides when to raise the level.

## Pros and Cons of the Options

### Level by project type, with a committed, shrink-only baseline and a config floor check

- Good, because every project can adopt it on the first day without lowering its bar later.
- Bad, because it needs a floor check and a growth check in addition to PHPStan itself.

### One high level for every project, with whatever baseline that produces

- Good, because it is simple to state.
- Bad, because an existing project would begin with a very large baseline of nullable and
  union-type findings, which makes the ratchet hard to review.

### A low starting level with a documented ratchet and no baseline

- Good, because it produces no baseline file.
- Bad, because nothing forces progress, and new code is analysed at the lowest level.

## More Information

- PHPStan baseline: <https://phpstan.org/user-guide/baseline>; rule levels:
  <https://phpstan.org/user-guide/rule-levels>; ignoring errors:
  <https://phpstan.org/user-guide/ignoring-errors>; configuration reference:
  <https://phpstan.org/config-reference>.
- Larastan: <https://github.com/larastan/larastan>.
- Pins and skeleton measurements: [verified-versions.md](../maintainers/verified-versions.md).
- Related: [0005](0005-explicit-exceptions.md), [0021](0021-gate-file-protection.md),
  [0036](0036-pest-replaces-phpunit-runner.md).
- Governs: the Laravel static-analysis rules (level floor, report parameters, baseline growth,
  described ignores and the level cadence).
