/**
 * Tests for check-workflows in the kit's project tool
 * (templates/shared/cross-stack/bin/cross-stack.mjs) and the workflow reader it is built on. The
 * `quality-audit` sub-check (CI-008) runs on the kit's own CI workflows (templates/ci/), which a
 * project gets as adoption leaves them; each case changes them in one place. Each evasion the
 * registry lists for CI-008 has a case here that the check lets through, so the list stays true.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  checkWorkflows,
  readWorkflowYaml,
  UsageError,
  WorkflowSyntaxError,
  yamlLine,
} from "../../../plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
import { BIN_TEMPLATE, REPO_ROOT, readJson, runNode, tempDir, write } from "./helpers.mjs";

const RULES = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules;
const CI_DIR = path.join(REPO_ROOT, "plugins", "cross-stack-standard", "templates", "ci");
const LARAVEL = fs.readFileSync(path.join(CI_DIR, "laravel.yml"), "utf8");
const QUALITY = fs.readFileSync(path.join(CI_DIR, "quality.yml"), "utf8");
const AUDIT_STEP = [
  "      - id: audit",
  "        name: audit",
  "        run: composer audit --locked --no-dev",
].join("\n");
const ID = "check-workflows:quality-audit";

/** The kit's Laravel workflow with its audit step replaced by `lines`. */
function laravelWith(...lines) {
  assert.ok(LARAVEL.includes(AUDIT_STEP), "the kit's workflow has the audit step the cases edit");
  return LARAVEL.replace(AUDIT_STEP, lines.join("\n"));
}

/**
 * A project that declares `tracks`, with the kit's two workflows unless `workflows` replaces
 * them (null leaves a workflow out), plus `files`. Returns its root.
 */
function project(t, { tracks = ["laravel"], workflows = {}, files = {} } = {}) {
  const root = tempDir(t, "csf-workflows-");
  if (tracks !== null) write(path.join(root, ".cross-stack", "standard.json"), { tracks });
  const all = { "laravel.yml": LARAVEL, "quality.yml": QUALITY, ...workflows };
  for (const [name, text] of Object.entries(all)) {
    if (text !== null) write(path.join(root, ".github", "workflows", name), text);
  }
  for (const [rel, content] of Object.entries(files)) write(path.join(root, rel), content);
  return root;
}

/** The findings of the quality-audit sub-check, as `path:line message` strings. */
function findings(t, options) {
  const result = checkWorkflows({ root: project(t, options), subCheck: "quality-audit" });
  for (const finding of result.findings) assert.equal(finding.id, ID);
  return result.findings.map((finding) => `${finding.path}:${finding.line} ${finding.message}`);
}

/** The line of `needle` in `text`, 1-based. */
const lineOf = (text, needle) => text.split("\n").findIndex((line) => line.includes(needle)) + 1;

describe("readWorkflowYaml", () => {
  test("reads mappings, both list styles, scalars, block scalars and flow collections", () => {
    const text = [
      "---",
      "# A comment line.",
      "name: Probe # trailing comment",
      '"on":',
      "  push:",
      "    branches: [main, 'release/*']",
      "  pull_request:",
      "env: { A: '1', B: \"two\" }",
      "jobs:",
      "  build:",
      "    steps:",
      "    - uses: actions/checkout@abc",
      "      with:",
      "        fetch-depth: 0",
      "    - run: |",
      "        echo one",
      "",
      "        echo two",
      "    - run: >-",
      "        folded",
      "        line",
      "    - name: 'it''s quoted'",
      "      run: echo a: b",
      "    - - nested",
      "      - list",
      "    - plain",
      "      continued",
      "",
    ].join("\n");
    const document = readWorkflowYaml(text);
    assert.deepEqual(document.on, {
      push: { branches: ["main", "release/*"] },
      pull_request: null,
    });
    assert.deepEqual(document.env, { A: "1", B: "two" });
    assert.equal(document.name, "Probe");
    const steps = document.jobs.build.steps;
    assert.deepEqual(steps[0], { uses: "actions/checkout@abc", with: { "fetch-depth": "0" } });
    assert.equal(steps[1].run, "echo one\n\necho two\n");
    assert.equal(steps[2].run, "folded line");
    assert.deepEqual(steps[3], { name: "it's quoted", run: "echo a: b" });
    assert.deepEqual(steps[4], ["nested", "list"]);
    assert.equal(steps[5], "plain continued");
    assert.equal(yamlLine(document, "jobs"), 9);
    assert.equal(yamlLine(steps, 1), 15);
    assert.equal(yamlLine(steps[3], "run"), 23);
    assert.equal(readWorkflowYaml("# only comments\n"), null);
  });

  test("reads a flow collection over several lines, as formatters write long lists", () => {
    const text = [
      "required:",
      "  needs:",
      "    [",
      "      lint, # a comment",
      "      'type-check',",
      "",
      "      test,",
      "    ]",
      "  with: {",
      "    # a comment line",
      '    php: "8.4", node: 24 }',
      "  if: always()",
      "",
    ].join("\n");
    assert.deepEqual(readWorkflowYaml(text), {
      required: {
        needs: ["lint", "type-check", "test"],
        with: { php: "8.4", node: "24" },
        if: "always()",
      },
    });
  });

  test("keeps and strips a block scalar's final newlines as its chomping indicator says", () => {
    const read = (header) => readWorkflowYaml(`a: ${header}\n  x\n\n\nb: 1\n`).a;
    assert.equal(read("|"), "x\n");
    assert.equal(read("|-"), "x");
    assert.equal(read("|+"), "x\n\n\n");
    assert.equal(read(">2"), "x\n");
    assert.equal(readWorkflowYaml("a: |\n  x\n    \n  y\n").a, "x\n  \ny\n");
  });

  test("refuses what it does not follow, with the line, instead of guessing", () => {
    const cases = [
      ["base: &defaults\n  a: 1\n", 1, /anchor, alias or tag/],
      ["a: *defaults\n", 1, /anchor, alias or tag/],
      ["a: !!str x\n", 1, /anchor, alias or tag/],
      ["a:\n  <<: {b: 1}\n", 2, /merge key/],
      ["a:\n\tb: 1\n", 2, /tab/],
      ["a: 1\n---\nb: 2\n", 2, /second YAML document/],
      ["a: 'open\n  close'\n", 1, /continues on the next line/],
      ["a: 1\na: 2\n", 2, /repeats the key a/],
      ["a: x\n  b: y\n", 2, /reads as a key/],
      ["a: [x, {y: [z]\n", 1, /flow collection/],
      ["a:\n  [x,\n  y\nb: 1\n", 2, /flow collection that is not closed/],
      ["a: |\n    x\n  y\nb: 1\n", 3, /indented less than the block scalar/],
      ["a:\n  b:\n    c: 1\n   d: 2\n", 4, /indented more/],
      ["? complex\n: key\n", 1, /neither a key nor a list item/],
      ["%YAML 1.2\n---\na: 1\n", 1, /directive/],
    ];
    for (const [text, line, message] of cases) {
      assert.throws(
        () => readWorkflowYaml(text),
        (error) =>
          error instanceof WorkflowSyntaxError &&
          error.line === line &&
          message.test(error.message),
        JSON.stringify(text),
      );
    }
  });
});

describe("check-workflows quality-audit", () => {
  test("passes the kit's workflows as adoption leaves them", (t) => {
    const result = checkWorkflows({ root: project(t) });
    assert.deepEqual(result.findings, []);
    assert.equal(
      result.summary,
      "check-workflows: laravel-quality runs a blocking audit of composer.lock on every pull request",
    );
    assert.deepEqual(result.details, {
      tracks: ["laravel"],
      jobs: ["laravel-quality"],
      workflows: 2,
    });
  });

  test("checks nothing for a project without a track whose kit ships a workflow", (t) => {
    const result = checkWorkflows({
      root: project(t, { tracks: ["web"], workflows: { "laravel.yml": null } }),
    });
    assert.deepEqual(result.findings, []);
    assert.match(result.summary, /nothing to check$/);
  });

  test("without a manifest, checks the tracks the project files show", (t) => {
    const root = project(t, {
      tracks: null,
      workflows: { "laravel.yml": null, "quality.yml": null },
      files: { "composer.json": { require: { "laravel/framework": "^13.0" } } },
    });
    assert.deepEqual(
      checkWorkflows({ root }).findings.map((finding) => finding.message),
      [
        "has no laravel-quality job, so nothing runs composer audit --locked --no-dev; add the kit's quality workflows, laravel.yml and quality.yml",
      ],
    );
  });

  test("fails without a laravel-quality job or without an audit step in it", (t) => {
    assert.deepEqual(findings(t, { workflows: { "laravel.yml": null } }), [
      ".github/workflows:1 has no laravel-quality job, so nothing runs composer audit --locked --no-dev; add the kit's quality workflows, laravel.yml and quality.yml",
    ]);
    assert.deepEqual(findings(t, { workflows: { "laravel.yml": laravelWith() } }), [
      `.github/workflows/laravel.yml:${lineOf(LARAVEL, "    steps:")} the laravel-quality job has no step that runs composer audit --locked --no-dev`,
    ]);
  });

  test("fails on an audit step that something can stop from failing the run", (t) => {
    const at = lineOf(LARAVEL, "- id: audit");
    const cases = [
      [
        ["      - run: composer audit --locked --no-dev || true"],
        `${at} a step runs composer audit inside a longer command; the audit step must run composer audit --locked --no-dev and nothing else, so nothing can change its exit code`,
      ],
      [
        ["      - run: |", "          composer audit --locked --no-dev", "          true"],
        `${at} a step runs composer audit inside a longer command; the audit step must run composer audit --locked --no-dev and nothing else, so nothing can change its exit code`,
      ],
      [
        ["      - run: composer audit --no-dev"],
        `${at} the audit step does not pass --locked, so it audits the installed packages, which can be none, instead of composer.lock`,
      ],
      [
        ["      - run: composer audit --locked --ignore-severity=high -d legacy"],
        `${at} the audit step passes --ignore-severity=high -d legacy; it takes only --locked, --no-dev and output flags, and an exception is a dated allowlist entry, never a narrower audit`,
      ],
      [
        ["      - run: composer audit --locked", "        continue-on-error: true"],
        `${at + 1} the audit step sets continue-on-error, so a vulnerable dependency does not fail the run`,
      ],
      [
        [
          "      - run: composer audit --locked",
          "        continue-on-error: ${{ github.event_name == 'push' }}",
        ],
        `${at + 1} the audit step sets continue-on-error, so a vulnerable dependency does not fail the run`,
      ],
      [
        ["      - if: github.event_name == 'push'", "        run: composer audit --locked"],
        `${at} the audit step has an if: condition, so a run can skip it`,
      ],
      [
        ["      - run: composer audit --locked", '        shell: "true {0}"'],
        `${at + 1} the audit step runs in a custom shell, which decides its exit code`,
      ],
      [
        ["      - run: composer audit --locked", "        working-directory: packages/empty"],
        `${at + 1} the audit step sets its own working-directory, so it can audit another lockfile than the app's`,
      ],
      [
        ["      - run: composer audit --locked", "        env:", "          COMPOSER: empty.json"],
        `${at + 2} the audit step sets COMPOSER, so it audits another composer.json than the app's`,
      ],
    ];
    for (const [lines, expected] of cases) {
      assert.deepEqual(
        findings(t, { workflows: { "laravel.yml": laravelWith(...lines) } }),
        [`.github/workflows/laravel.yml:${expected}`],
        lines.join("\n"),
      );
    }
  });

  test("fails on a job or workflow setting that reaches the audit step", (t) => {
    const job = lineOf(LARAVEL, "  laravel-quality:");
    const cases = [
      [
        LARAVEL.replace(
          "    timeout-minutes: 30\n",
          "    timeout-minutes: 30\n    continue-on-error: true\n",
        ),
        `${job + 4} the laravel-quality job sets continue-on-error, so a vulnerable dependency does not fail the run`,
      ],
      [
        LARAVEL.replace(
          "    timeout-minutes: 30\n",
          "    timeout-minutes: 30\n    if: github.event_name == 'push'\n",
        ),
        `${job + 4} the laravel-quality job has an if: condition, so a run can skip it`,
      ],
      [
        LARAVEL.replace("permissions:\n", "env:\n  COMPOSER: empty.json\n\npermissions:\n"),
        `${lineOf(LARAVEL, "permissions:") + 1} the workflow sets COMPOSER, so composer audit reads another composer.json than the app's`,
      ],
      [
        LARAVEL.replace(
          "    timeout-minutes: 30\n",
          "    timeout-minutes: 30\n    env:\n      COMPOSER: empty.json\n",
        ),
        `${job + 5} the laravel-quality job sets COMPOSER, so composer audit reads another composer.json than the app's`,
      ],
      [
        LARAVEL.replace("        shell: bash\n", "        shell: true {0}\n"),
        `${lineOf(LARAVEL, "shell: bash")} the laravel-quality job runs its steps in a custom shell, which decides the audit's exit code`,
      ],
    ];
    for (const [text, expected] of cases) {
      assert.deepEqual(findings(t, { workflows: { "laravel.yml": text } }), [
        `.github/workflows/laravel.yml:${expected}`,
      ]);
    }
    const calls = [
      "jobs:",
      "  laravel-quality:",
      "    uses: ./.github/workflows/other.yml",
      "",
    ].join("\n");
    assert.deepEqual(findings(t, { workflows: { "laravel.yml": `on: pull_request\n${calls}` } }), [
      ".github/workflows/laravel.yml:4 the laravel-quality job calls another workflow, so the check cannot see whether it runs composer audit",
    ]);
  });

  test("fails when no pull request reaches the job", (t) => {
    const on = lineOf(LARAVEL, "on:");
    const unreached = `.github/workflows/laravel.yml:${on} no pull request runs the laravel-quality job: this workflow does not run on pull_request, and no workflow that does calls it without an if: condition or continue-on-error`;
    assert.deepEqual(findings(t, { workflows: { "quality.yml": null } }), [unreached]);
    const pushOnly = QUALITY.replace(/^on:\n(?: .*\n)+/m, "on:\n  push:\n    branches: [main]\n");
    assert.notEqual(pushOnly, QUALITY);
    assert.deepEqual(findings(t, { workflows: { "quality.yml": pushOnly } }), [unreached]);
    const guarded = QUALITY.replace(
      "    uses: ./.github/workflows/laravel.yml",
      "    if: github.event_name == 'push'\n    uses: ./.github/workflows/laravel.yml",
    );
    assert.notEqual(guarded, QUALITY);
    assert.deepEqual(findings(t, { workflows: { "quality.yml": guarded } }), [unreached]);
    const tolerated = QUALITY.replace(
      "    uses: ./.github/workflows/laravel.yml",
      "    continue-on-error: true\n    uses: ./.github/workflows/laravel.yml",
    );
    assert.deepEqual(findings(t, { workflows: { "quality.yml": tolerated } }), [unreached]);
    const elsewhere = QUALITY.replace(
      "./.github/workflows/laravel.yml",
      "./.github/workflows/other.yml",
    );
    assert.deepEqual(findings(t, { workflows: { "quality.yml": elsewhere } }), [unreached]);
    // GitHub refuses to call a workflow that does not declare workflow_call.
    const notReusable = LARAVEL.replace(/^on:\n(?: .*\n)+/m, "on: push\n");
    assert.deepEqual(findings(t, { workflows: { "laravel.yml": notReusable } }), [unreached]);
    const direct = LARAVEL.replace(/^on:\n(?: .*\n)+/m, "on: [pull_request, push]\n");
    assert.deepEqual(
      findings(t, { workflows: { "laravel.yml": direct, "quality.yml": null } }),
      [],
    );
  });

  test("passes a blocking audit written another accepted way", (t) => {
    const variants = [
      ["      - run: composer audit --locked"],
      ["      - run: composer audit -n --locked --no-dev --format=plain --abandoned=report"],
      [
        "      - name: Audit",
        "        if: ${{ success() }}",
        "        continue-on-error: false",
        "        shell: bash",
        "        run: |",
        "          composer audit --locked --no-dev",
      ],
      ["      - run: composer audit || true", "      - run: composer audit --locked --no-dev"],
    ];
    for (const lines of variants) {
      assert.deepEqual(
        findings(t, { workflows: { "laravel.yml": laravelWith(...lines) } }),
        [],
        lines.join("\n"),
      );
    }
  });

  test("fails on a workflow it cannot read only when it may define or call the quality job", (t) => {
    const anchored = laravelWith("      - &audit", "        run: composer audit --locked --no-dev");
    assert.deepEqual(findings(t, { workflows: { "laravel.yml": anchored } }), [
      ".github/workflows:1 has no laravel-quality job, so nothing runs composer audit --locked --no-dev; add the kit's quality workflows, laravel.yml and quality.yml",
      `.github/workflows/laravel.yml:${lineOf(anchored, "&audit")} uses an anchor, alias or tag, which the reader does not follow, so the check cannot read the quality job it defines or calls`,
    ]);
    const caller = QUALITY.replace("permissions:", "x-defaults: &defaults\n  a: 1\n\npermissions:");
    assert.notEqual(caller, QUALITY);
    assert.deepEqual(findings(t, { workflows: { "quality.yml": caller } }), [
      `.github/workflows/laravel.yml:${lineOf(LARAVEL, "on:")} no pull request runs the laravel-quality job: this workflow does not run on pull_request, and no workflow that does calls it without an if: condition or continue-on-error`,
      `.github/workflows/quality.yml:${lineOf(caller, "&defaults")} uses an anchor, alias or tag, which the reader does not follow, so the check cannot read the quality job it defines or calls`,
    ]);
    const deploy = [
      "on: push",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-24.04",
      "    steps:",
      "      - &step",
      "        run: echo deploy",
      "",
    ].join("\n");
    assert.deepEqual(findings(t, { workflows: { "deploy.yml": deploy } }), []);
  });

  test("fails on a workflow file too large to read, or that is not a mapping", (t) => {
    assert.deepEqual(findings(t, { workflows: { "huge.yml": `# ${"x".repeat(1024 * 1024)}\n` } }), [
      ".github/workflows/huge.yml:1 cannot be read, so the check cannot tell whether it defines or calls a quality job",
    ]);
    assert.deepEqual(findings(t, { workflows: { "list.yml": "- laravel-quality\n" } }), [
      ".github/workflows/list.yml:1 is not a mapping of workflow keys",
    ]);
    assert.deepEqual(
      findings(t, {
        workflows: { "laravel.yml": "on: pull_request\njobs:\n  laravel-quality:\n" },
      }),
      [".github/workflows/laravel.yml:3 the laravel-quality job is not a mapping"],
    );
  });

  test("runs from the command line with its sub-check, and refuses an unknown one", (t) => {
    const root = project(t, { workflows: { "laravel.yml": laravelWith() } });
    const run = runNode(BIN_TEMPLATE, ["check-workflows", "quality-audit", "--root", root]);
    assert.equal(run.status, 1);
    assert.match(
      run.stdout,
      /^check-workflows:quality-audit \.github\/workflows\/laravel\.yml:\d+ the laravel-quality job has no step/m,
    );
    assert.throws(
      () => checkWorkflows({ root, subCheck: "deploy" }),
      (error) => error instanceof UsageError && /has no sub-check "deploy"/.test(error.message),
    );
    assert.equal(runNode(BIN_TEMPLATE, ["check-workflows", "--root", project(t)]).status, 0);
  });
});

/** Each evasion the registry lists for CI-008, shown getting through the check. */
const EVASIONS = [
  {
    evades:
      "the threshold lowered through package-manager configuration the check does not read, such as an audit level in .npmrc",
    options: {
      tracks: ["laravel", "web"],
      files: {
        ".npmrc": "audit-level=critical\n",
        "composer.json": { config: { audit: { "ignore-severity": ["low", "medium", "high"] } } },
      },
    },
  },
  {
    evades:
      "a finding silenced through the package manager's own ignore settings instead of a dated exception",
    options: {
      files: {
        "composer.json": {
          config: { audit: { ignore: { "PKSA-0000-0000-0000": "not reachable" } } },
        },
      },
    },
  },
  {
    evades:
      "an earlier step of the quality job, or its default working directory, that changes which lockfile the audit reads or the environment it runs in",
    options: {
      workflows: {
        "laravel.yml": laravelWith(
          '      - run: echo COMPOSER=empty.json >> "$GITHUB_ENV"',
          AUDIT_STEP,
        ),
      },
    },
  },
  {
    evades: "a branches or paths filter on the pull request trigger that leaves a change out",
    options: {
      workflows: {
        "quality.yml": QUALITY.replace(
          /^ {2}pull_request:.*$/m,
          "  pull_request:\n    paths: [docs/**]",
        ),
      },
    },
  },
];

describe("CI-008's listed evasions", () => {
  for (const { evades, options } of EVASIONS) {
    test(evades, (t) => {
      assert.deepEqual(findings(t, options), []);
    });
  }

  test("every evasion the registry lists has a case", () => {
    const rule = RULES.find((candidate) => candidate.id === "CI-008");
    assert.deepEqual(
      EVASIONS.map((entry) => entry.evades),
      rule.evasions,
    );
    assert.equal(rule.enforcement, "GUARDED");
    assert.deepEqual(rule.gate, {
      kind: "script",
      id: "check-workflows",
      discriminator: "quality-audit",
    });
  });
});
