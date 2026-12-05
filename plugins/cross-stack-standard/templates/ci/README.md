# CI templates

The GitHub Actions workflows of the Cross-Stack Standard kit, which
`/cross-stack-standard:adopt` copies into `.github/workflows/` ([ADR 0090](../../../../docs/decisions/0090-ci-contract.md)).
The kit owns `laravel.yml`: `/cross-stack-standard:upgrade` replaces it while the project has not
edited it. `quality.yml` is written when the project has none and is the project's own from then
on; for an app in a subdirectory it passes that directory as `working-directory`. When the
repository root lies above the project root, the installer copies neither and says so. This README
itself is not copied.

| Template      | What it does                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `quality.yml` | Runs the quality jobs on every pull request and on pushes to the default branch; make its checks required                 |
| `laravel.yml` | The reusable Laravel quality job, `laravel-quality`: one step for each member of the app's `composer check`, in its order |

The Laravel job installs the app's dependencies, then runs `format` (`composer lint`, BE-002),
`analyse` (`composer analyse`, BE-003), `standard` (`composer standard`, and in a pull request
`check-baselines phpstan --base` with the base commit, BE-005), `test` (`composer test`) and,
last, `audit` (`composer audit --locked --no-dev`, CI-008), which needs the network and so is not
a member of `composer check`; `composer standard` runs `check-workflows quality-audit`, which fails
when the audit step is missing or anything around it can stop it failing the run. A failure names
its step, and a developer repeats any step with the same command locally. Its
inputs are the app's directory, for a monorepo, and the PHP version.

Both workflows run with a read-only token and no secrets, keep no credentials after checkout and
pin every action to a full commit SHA. The fixture matrix runs the `format` and `analyse` steps
in the Laravel fixture host through `scripts/lib/fixtures/ci-gate.mjs`; the coverage floor
(BE-013) joins the job with its gate.
