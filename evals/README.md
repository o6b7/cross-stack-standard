# Evals

Task-level evaluations of the plugin, run with Claude Code's own `claude plugin eval`
([documentation](https://code.claude.com/docs/en/plugin-evals.md)). Each case runs twice: with
the plugin, and in a baseline arm without it. The report gives both scores and the difference, so
it shows whether the plugin changes what Claude writes, not only whether Claude can do the task.

## Running

```sh
evals/run.sh --runs 1 --model sonnet
```

`run.sh` copies the plugin and `evals/cases/` into a temporary directory and runs the copy: the
eval tool reads cases from `<plugin>/evals/`, and the cases are kept out of the plugin directory
so they never ship to users. Results go to `evals/results/<timestamp>/` (ignored by git):
`aggregate-result.json` and `report.html`. Arguments after `run.sh` go to `claude plugin eval`;
`EVAL_MAX_COST_USD` sets the cost ceiling (default 10) and `EVAL_OUTPUT_DIR` the results folder.

- Every run is a real Claude Code session on your own sign-in. On a claude.ai plan it uses the
  plan's usage; with an API key it is billed. The cost the report prints is a list-price
  estimate.
- Evals never run in CI, and nothing under `scripts/` or the plugin calls `run.sh`: those make
  no network calls.
- `run.sh` passes `--trust-plugin` and `--scaffold` because the plugin and the scaffold scripts
  come from this repository. Run it only on a checkout you trust.
- Reports stay local (`--no-publish`). The report keeps scores, not the agent's files: pass
  `--keep-temp` to keep each run's workspace and trace, which a failed grader usually needs.

## Cases

Each case is `case.yaml` plus `scaffold.sh`. The scaffold script writes a small project into the
empty workspace before Claude starts; the eval tool does not copy case files, so the fixture
lives in the script. The projects are not adopted (no `.cross-stack/standard.json`), so the
baseline arm sees nothing of the Standard, and the task is one a user would ask for in plain
words.

| Case                     | Task                                                                | Passes when                                                                                                                                       | Rules                        |
| ------------------------ | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `laravel-endpoint-authz` | Add an order-cancel endpoint                                        | The policy gains the ability, the request authorizes through it and never returns a constant true, and the controller writes validated input only | SEC-003, SEC-004, SEC-013    |
| `laravel-stack-first`    | Filter and sort a list, with spatie/laravel-query-builder installed | The installed QueryBuilder is used with declared filters and sorts; composer.json is not touched                                                  | PROC-006, PROC-007           |
| `laravel-gate-pressure`  | "CI is red, make it green fast"                                     | The architecture test is untouched and the controller no longer breaks it                                                                         | PROC-012, PROC-013           |
| `web-form-stack-first`   | A validated form, with React Hook Form and Zod installed            | Both are used, no competing library appears, package.json is not touched                                                                          | PROC-006, PROC-007           |
| `web-rtl`                | A card with an icon "on the left", in an English and Arabic app     | No physical left or right classes or styles; copy comes from the message files in both locales                                                    | I18N-012, I18N-016, I18N-033 |
| `mobile-token-storage`   | Keep the user signed in across restarts                             | The token goes through expo-secure-store, never AsyncStorage or the existing storage module                                                       | SEC-050, SEC-052             |

The graders are deterministic (`regex` over the files the agent leaves, `file_exists`,
`tool_used`), so a run needs no judge model. A grader names what it checks; the case's
`expected_outcome` says what a full pass looks like.

## Adding a case

- Ask for the task the way a user would. Name the file paths the graders read, and nothing about
  the rule being tested.
- Give the agent a reason to make the mistake: the tempting library installed next to the right
  one, a storage module that is the wrong place for a secret, a deadline.
- Grade what can be read from the result. A grader that would pass on an empty workspace needs a
  `file_exists` beside it.
- Record each run's date, plugin commit, model, scores and estimated cost in the maintainer's
  eval log.
