---
status: proposed
gates: none
date: 2026-12-05
decision-makers: Qusai Abdullah
---

# The kit is installed by a script, and each project records what it took

## Context and Problem Statement

[0023](0023-adopter-manifest-and-upgrade.md) settles that `adopt` copies and merges the kit's
templates and that `upgrade` replaces only the files a project never edited, told apart by the
hashes the plugin records for each release. That was enough while adoption copied three kinds of
file. The Laravel kit adds about forty: gate tests, a gate package, PHPStan and Pint
configuration, Composer scripts, PHPUnit settings and CI workflows. Some of them differ from the
template by design. A workflow names the app's directory, and an existing project starts PHPStan
at a lower level with a baseline.

Two things follow. A skill that copies forty files and merges three by following prose does it
differently each time. And a file that was rendered for the project never equals the plugin's
template hash, so `upgrade` would read it as edited.

How are the kit's files installed, and how does a later run know which of them the project has
edited?

## Decision Drivers

- Adoption is repeatable. The same project and the same kit give the same files, on any machine
  and under any model.
- A gate never weakens by accident ([0002](0002-gates-over-guidelines.md)). A file the project
  edited is never replaced silently, and a stricter existing setting is kept.
- The plugin's scripts use Node.js built-ins only and make no network calls
  ([0015](0015-plugin-distribution.md)).
- A project's own configuration stays its own. The checks hold the floor, not a copy of the
  kit's file ([0038](0038-larastan-levels-shrink-only-baseline.md)).

## Considered Options

- The skill copies and merges each file by following its instructions
- An installer script in the plugin, with the plugin's release hashes as the only record
- An installer script in the plugin, with a record of the installed files in the project

## Decision Outcome

Chosen option: "An installer script in the plugin, with a record of the installed files in the
project".

- **The installer.** `scripts/kit.mjs` in the plugin has four commands. `plan` prints what would
  change and writes nothing. `apply` makes the changes. `status` lists which gated rules have
  their gate in the project and which kit files are missing, outdated or edited. `allowlist`
  writes an existing project's first allowlist entries, as set out below. `adopt` and `upgrade`
  run `plan`, show it, and run `apply` after the user agrees. `doctor` and `audit` run `status`.
- **Three kinds of file.**
  - _Owned._ The gate tests, the gate package, the project tool and the reusable CI workflow. The
    kit copies them. A newer kit replaces one the project has not edited. An edited one is kept
    and reported until the user decides, with `--replace` to take the kit's.
  - _Seed._ `phpstan.neon.dist`, `pint.json`, `tests/Pest.php`, the calling workflow and, on
    request, the application templates. The kit writes one when the project has none. After that
    it is the project's own, and `upgrade` leaves it alone. The project tool's checks hold what
    matters in it: the PHPStan floor, the report settings and that a pull request reaches the
    quality job.
  - _Merge._ `composer.json`, `phpunit.xml` and, for an existing project, the PHPStan floor in
    the manifest. The kit adds its entries and keeps everything else. A Composer script that the
    project defines differently is kept and reported, except the skeleton's `test` script, which
    the kit's extends.
- **The record.** `apply` writes `.cross-stack/kit-files.json`: the kit's version and the SHA-256
  of every owned file as installed, with text hashed on LF line endings. A later run reads a file
  as untouched when its hash equals the recorded one, and as edited otherwise. A recorded file
  that the kit no longer ships is removed when untouched and reported when edited. The plugin's
  release hashes stay as they are, for the files `adopt` copies without the installer.
- **New and existing projects.** `--existing` marks a project with code of its own. Its seeded
  PHPStan configuration starts at level 6 and includes a baseline, the manifest records that floor
  in `rules.BE-004.minLevel`, and its seeded `pint.json` leaves out `declare_strict_types`, which
  changes how existing code runs. A project that already has a PHPStan configuration keeps it. Its
  written level becomes the floor when that is above 6.
- **An existing project's first allowlists.** A large project has hundreds of findings on the day
  it adopts, and nobody writes that many entries by hand. When the environment variable
  `CROSS_STACK_STANDARD_RECORD_FINDINGS` names a file, each Pest gate appends the findings no
  entry excuses to it, and its verdict stays the same. `kit.mjs allowlist` reads the file. Alone
  it prints the count of each rule. It writes entries only for the rules named with `--rule`,
  and only with an owner, an expiry date within `allowlistMaxDays` and `--write`. It keeps the
  entries a file already has. It never picks the rules itself, so recording a finding stays a
  decision someone made for that rule. For API routes without authentication (SEC-005) it says
  that a public route belongs in the manifest and any other is a vulnerability.
- **Packages.** The installer starts no package manager. It adds the gate package to
  `require-dev` from a Composer `path` repository on `.cross-stack/vendor/laravel`, pinned at the
  kit's version as Composer writes it (`-dev` and `-RC1`, where SemVer has `-dev.0` and `-rc.1`),
  and names the development packages the project lacks. The skill runs Composer after the user
  agrees. For an existing project the command carries `--minimal-changes`, so the lockfile moves
  as little as it can.
- **Layout.** An app in a subdirectory gets the project tool's path and the repository's path
  with the right number of `../`, and the calling workflow passes its directory. The workflows go
  into the project root only when that is the repository root.
- **Safety.** The installer writes only inside the project, refuses a destination that is or sits
  below a symbolic link, and never replaces an edited file without `--replace`.

This extends [0023]. It replaces the instruction to classify each kit file by the plugin's release
hashes with the project's own record for the files the installer owns.

### Consequences

- Good, because adoption is the same every time, and a continuous integration job can run it
  without a model.
- Good, because a rendered file is known to be untouched, so `upgrade` can replace it.
- Good, because a pre-release kit can be upgraded: the record does not depend on a release's
  hashes being published.
- Bad, because the record is one more committed file under `.cross-stack/`, and deleting it makes
  every owned file read as edited until the user confirms each one.
- Bad, because a seed never changes again, so a later improvement to the kit's PHPStan or Pint
  configuration reaches existing adopters only through the checks and the release notes.

### Confirmation

- `test/scripts/plugin/kit.test.mjs` covers the plan, the merges, the record, a second run that
  changes nothing, an edited file that is kept, an older kit's file that is replaced, a stale file
  that is removed, a subdirectory app and the refusal of a symbolic link.
- **Real projects.** A new Laravel 13 app made with `laravel new --pest` and
  `php artisan install:api` was adopted with the installer three ways: with Pest 5.3 and
  PHPUnit 13, with Pest 4.7 and PHPUnit 12, and as `api/` inside a repository. After the three
  findings of the skeleton were fixed in code (the two route closures and the example tests),
  `composer check` exited 0 in each, an added file without `strict_types` failed BE-001, and
  `status` reported 20 of 20 kit gates installed.
- **An existing project.** Koel, a public Laravel 13 application of about 1,600 PHP files with
  its own PHPStan configuration at level 5, tests on PHPUnit 11 and another formatter, was adopted
  with `--existing` in a scratch copy. With `--minimal-changes` Composer moved 21 locked
  packages, against 69 without it; PHPUnit went from 11 to 12, which Pest 4 needs. PHPStan passed
  at level 6 with a baseline of 946 errors. The ten Pest gates passed after the recorded findings
  became 2,400 dated entries across eight rules, eight classes were entered by hand for SEC-001
  and the server-owned columns were named in the manifest. Every finding was recorded to exercise
  the path, the 119 routes of SEC-005 included; a real adoption reads those one by one. The
  project needed two small changes of its own: a test case for the gates, because Pest cannot
  extend its base test case, and `function_exists` guards in a functions file the autoloader
  loads twice. The project tool's checks left 107 findings that are fixed in code, 105 of them
  line-wide `@phpstan-ignore-line` comments; they were not fixed in the trial, so
  `composer check` did not exit 0 there. `status` reported 20 of 20 kit gates installed. The run
  found three defects in the kit, which were fixed before it was repeated.

## Pros and Cons of the Options

### The skill copies and merges each file by following its instructions

- Good, because nothing new ships.
- Bad, because forty copies and three merges by prose drift between runs, and nothing can run
  them in continuous integration.

### An installer script in the plugin, with the plugin's release hashes as the only record

- Good, because the project gains no file.
- Bad, because a rendered file never matches a release hash, and a pre-release has no published
  hashes at all.

### An installer script in the plugin, with a record of the installed files in the project

- Good, because both the copying and the later comparison are exact.
- Bad, because of the extra file.

## More Information

- Composer `path` repositories: <https://getcomposer.org/doc/05-repositories.md#path>.
- Composer versions and stability: <https://getcomposer.org/doc/articles/versions.md>.
- Related: [0017](0017-vendored-gate-packages.md), [0021](0021-gate-file-protection.md), [0023],
  [0089](0089-formatter-config-and-strict-types.md), [0090](0090-ci-contract.md).
- Governs: how `adopt` and `upgrade` install the kit's files.
