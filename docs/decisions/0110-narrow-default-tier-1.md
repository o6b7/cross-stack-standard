---
status: accepted
gates: none
date: 2026-11-22
decision-makers: Qusai Abdullah
---

# Narrow the default Tier 1: the stack table and dependency records move to Tier 2

## Context and Problem Statement

Tier 1 applies to every adopting project and holds the rules that prevent the costliest incidents
([0008](0008-tiers-and-invariants.md)). Three of its process rules ask a small project for records
that the tier model itself places in Tier 2:

- PROC-009 asks for a decision record with every new runtime dependency, but an adopter keeps a
  numbered decision log only at Tier 2 ([0001](0001-record-architecture-decisions.md), [0008]), so
  a Tier-1 project has no log to put the record in.
- PROC-005 asks every project to keep a stack table in its manifest. The table helps a team that
  has to agree on its libraries; in any project the installed `composer.json` and `package.json`
  already say which library serves a concern, and the agent reads them before adding code
  ([0006](0006-stack-first.md)).
- PROC-002 asks a project that stays at Tier 1 while two triggers hold to record why, again in a
  decision log that Tier 1 does not keep, and makes every adoption collect the triggers.

How much of the tier and stack paperwork applies to a project that has not asked for it?

## Decision Drivers

- Tier 1 stays small enough to adopt in one sitting ([0008]).
- A rule never requires a record that its own tier does not keep.
- Stack-first's protection stays in Tier 1: the installed library wins and no competing library is
  added (PROC-006, PROC-007, PROC-008).
- `adopt` asks only what it needs to install the gates.

## Considered Options

- Keep the three rules in the default Tier 1
- Move all three to Tier 2
- Make all three default-off in Tier 1
- Move PROC-005 and PROC-009 to Tier 2, and make PROC-002 an opt-in Tier-1 rule

## Decision Outcome

Chosen option: "Move PROC-005 and PROC-009 to Tier 2, and make PROC-002 an opt-in Tier-1 rule",
because the stack table and the dependency record belong with the decision log that Tier 2 adds,
while the tier check only means something in a Tier-1 project, and only for a team that wants it.

- **PROC-005 and PROC-009 are Tier 2.** A Tier-2 project keeps the stack table in its manifest and
  lands each new runtime dependency with a decision record that names the alternatives. In a
  Tier-1 project the agent still reads the installed manifests and asks before adding a
  dependency, and records nothing.
- **PROC-002 stays in Tier 1, under invariant 7, and is off by default.** A project turns it on
  with `rules.PROC-002.enabled`; from then on, staying at Tier 1 while two triggers hold needs a
  recorded reason, as [0008] describes.
- **Adoption.** `adopt` still asks for the tier and names the triggers; it asks for a reason to
  stay at Tier 1 only when PROC-002 is on.
- This amends [0006] (the stack table and the dependency record) and [0008] (the recorded reason
  for staying at Tier 1). Their other decisions stand.

Moving PROC-002 to Tier 2 was rejected because a Tier-2 rule about declining Tier 2 never applies.
Making all three default-off was rejected because a Tier-2 project should keep the table and the
records without switching them on one by one.

### Consequences

- Good, because a small project adopts Tier 1 without a decision log, a stack table or a written
  tier justification.
- Good, because each rule now asks only for records its tier keeps.
- Bad, because a Tier-1 project that grows can add dependencies without a written reason; the
  remedy is re-checking the tier triggers when the team or the project's lifetime changes.
- Bad, because the number of Tier-1 rules with a gate target drops by two, so the roadmap counts
  change.

### Confirmation

The registry records each rule's tier and default, and `check-registry` validates them against the
registry schema, which requires a default-off rule to name its switch in `configurable`. The three
rules keep their planned gates.

## More Information

- Amends: [0006](0006-stack-first.md), [0008](0008-tiers-and-invariants.md).
- Related: [0001](0001-record-architecture-decisions.md),
  [0023](0023-adopter-manifest-and-upgrade.md).
- Governs: the tier of PROC-005 and PROC-009, and the default of PROC-002.

[0006]: 0006-stack-first.md
[0008]: 0008-tiers-and-invariants.md
