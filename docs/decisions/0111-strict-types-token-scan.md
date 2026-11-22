---
status: proposed
gates: none
date: 2026-11-22
decision-makers: Qusai Abdullah
---

# BE-001 reads strict types with PHP's tokenizer, not Pest's toUseStrictTypes()

## Context and Problem Statement

Rule BE-001 requires every namespaced PHP file to declare `strict_types=1`. Its records chose the
check: `expect(['App', 'Database'])->toUseStrictTypes()` with an ignore list drawn from the rule's
allowlist ([0036](0036-pest-replaces-phpunit-runner.md)), labelled FORCED
([0089](0089-formatter-config-and-strict-types.md)). FORCED means no known way around the gate
([0002](0002-gates-over-guidelines.md)).

Building the gate on Pest 5.3.7 showed that `toUseStrictTypes()` cannot carry that label
([verified-versions.md](../maintainers/verified-versions.md)):

- It checks only the classes Pest's architecture layer finds in the configured namespaces. A
  namespaced file of functions and a class whose file name does not match it pass unchecked.
- It matches the declaration with a regular expression whose `m` flag lets any line start a match,
  so `declare(strict_types=1);` inside a heredoc or a nowdoc satisfies it.
- A `@pest-arch-ignore-line` comment on the `<?php` line makes a file pass, without an allowlist
  entry.
- It rejects declarations that PHP accepts, such as `declare(ticks=1, strict_types=1);`.
- It needs the project's namespaces as configuration (`rules.BE-001.namespaces`), and its ignore
  list compares class names by prefix, while BE-001's allowlist names files.

How does BE-001 check every namespaced PHP file, as PHP reads it, with no known way around?

## Decision Drivers

- A FORCED label holds only when no evasion is known ([0002]).
- The check reads the declaration as PHP does, so it neither passes a file that runs in loose mode
  nor fails one that runs in strict mode.
- The gate checks the files that Pint's `declare_strict_types` fixer fixes, so a failing file is
  one `pint` run away from passing ([0089]).
- An exception is a dated allowlist entry that names a file ([0005](0005-explicit-exceptions.md)),
  and an entry that excuses nothing fails the gate, so the list only shrinks.
- A maintained tool is used where it fits; where none does, the code says why
  ([0006](0006-stack-first.md)).

## Considered Options

- Keep `toUseStrictTypes()` and label BE-001 GUARDED, its gaps listed as evasions
- Keep `toUseStrictTypes()` and add a second check for the files it does not see
- Read every file Pint formats with PHP's tokenizer, in the gate package

## Decision Outcome

Chosen option: "Read every file Pint formats with PHP's tokenizer, in the gate package", because it
is the only option that checks every namespaced file in the formatter's reach the way PHP reads it,
so BE-001 keeps its FORCED label.

- **Files.** The gate reads the files Pint formats by default: every `*.php` file of the project
  except Blade views and IDE helper files, and except what lies in `bootstrap/cache`, in a
  directory named `build`, `node_modules`, `storage` or `vendor`, in a dot directory or behind a
  link. A file outside that set is one Pint never fixes either.
- **Reading.** `StrictTypes` in the gate package tokenizes each file with `PhpToken`. A file that
  declares a namespace passes when one of the `declare` statements before its first other
  statement sets `strict_types` to 1, in any integer notation, as PHP decides; comments, the open
  tag and a shebang line may come first.
- **Exceptions.** An entry of `.cross-stack/allowlists/BE-001.json` names a file by its path from
  the project root until its expiry date. An entry that excuses no file fails the gate.
- **Test.** The kit's `tests/Unit/CrossStackStandard/StrictTypesTest.php` runs the check without
  booting the app. Pest's `toUseStrictTypes()` stays available to projects; the Standard does not
  wrap it, because no option of it reaches the files it skips.
- **Configuration.** `rules.BE-001.namespaces` is dropped: the check needs no list of namespaces.
- This amends [0036] (the line that enforces strict types with `toUseStrictTypes()`) and [0089]
  (its Confirmation line, and brownfield files feeding the architecture test's ignore list). Their
  other decisions stand.

### Consequences

- Good, because every namespaced file is checked, files of functions and misnamed classes
  included, with no namespace to configure.
- Good, because the gate and Pint's fixer cover the same files.
- Good, because an allowlist entry names a file, as a reviewer reads it, and a stale entry fails.
- Bad, because the gate package carries a small reader of PHP's `declare` rules, which must change
  if PHP changes them; the package's tests hold each case of the current rules.
- Bad, because a namespaced file in a directory Pint leaves out, such as one named `build`, is
  checked by neither.

### Confirmation

The kit's test fails the BE-001 violation fixture, a namespaced class without the declaration, and
passes its clean overlay, a file the allowlist excuses ([0004](0004-fail-then-pass.md)). The gate
package's tests cover the declaration's notations, the files Pint leaves out and the allowlist, and
`test/scripts/plugin/laravel-gates.test.mjs` runs the kit's test on a file of functions, a misnamed
class, a declaration after a comment and a stale allowlist entry. FORCED.

## Pros and Cons of the Options

### Keep `toUseStrictTypes()` and label BE-001 GUARDED, its gaps listed as evasions

- Good, because the check stays one line of a maintained library.
- Bad, because files of functions and misnamed classes stay unchecked, and a comment switches the
  check off for a file.
- Bad, because the project's namespaces must be configured and kept current.

### Keep `toUseStrictTypes()` and add a second check for the files it does not see

- Good, because the library still checks the classes.
- Bad, because the second check must read the declaration anyway, so the library adds a second
  answer that can disagree, and its regular expression and ignore comment remain.

### Read every file Pint formats with PHP's tokenizer, in the gate package

- Good, because the check reads the declaration as PHP does, in every file Pint formats.
- Good, because no namespace list or ignore list is configured.
- Bad, because the Standard maintains the reader and its file list, about 250 lines of PHP, and
  their tests.

## More Information

- PHP's `declare` and strict typing:
  <https://www.php.net/manual/en/control-structures.declare.php>,
  <https://www.php.net/manual/en/language.types.declarations.php#language.types.declarations.strict>.
- `PhpToken`: <https://www.php.net/manual/en/class.phptoken.php>.
- Pest's `toUseStrictTypes()`: <https://pestphp.com/docs/arch-testing>.
- The behaviour of Pest 5.3.7, Pint 1.32.3 and PHP that this record relies on:
  [verified-versions.md](../maintainers/verified-versions.md).
- Related: [0017](0017-vendored-gate-packages.md), [0021](0021-gate-file-protection.md),
  [0037](0037-phpstan-rules-and-reflection-tests.md).
- Governs: how BE-001 is checked.
