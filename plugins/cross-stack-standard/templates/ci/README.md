# CI templates

The GitHub Actions workflows of the Cross-Stack Standard kit, which
`/cross-stack-standard:adopt` will copy into `.github/workflows/` ([ADR 0090](../../../../docs/decisions/0090-ci-contract.md)).
Until the kits ship, `adopt` and `upgrade` apply none of them. This README itself is not copied.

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
