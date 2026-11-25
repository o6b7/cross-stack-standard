/**
 * The `ci` gate command (scripts/lib/fixtures/ci-gate.mjs) and the workflow it runs, the kit's
 * Laravel quality job (templates/ci/laravel.yml). The command's own behaviour needs only bash. The
 * gate cases run the workflow's format and analyse steps in a work directory of the laravel
 * fixture host, as the fixture runner does: the variants each step catches, and that each evasion
 * the registry lists for BE-002 and BE-003 still gets through, so that the list stays true. They
 * need PHP and the host's installed dependencies, and skip without them unless
 * CROSS_STACK_REQUIRE_LARAVEL_HOST=1, as in CI's fixtures job.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { CiGateError, findStep, main } from "../../../scripts/lib/fixtures/ci-gate.mjs";
import { loadHost } from "../../../scripts/lib/fixtures/host.mjs";
import { buildWorkdir } from "../../../scripts/lib/fixtures/workdir.mjs";
import { parseWorkflowSteps } from "../../../scripts/lib/gate-presence/workflow-steps.mjs";
import { REPO_ROOT, readJson } from "../plugin/helpers.mjs";

const TEMPLATES = path.join(REPO_ROOT, "plugins", "cross-stack-standard", "templates");
const WORKFLOW = path.join(TEMPLATES, "ci", "laravel.yml");
const HARNESS_DIR = path.join(REPO_ROOT, "test", "harness");
const RULES = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules;
const REQUIRED = process.env.CROSS_STACK_REQUIRE_LARAVEL_HOST === "1";
const HAS_BASH = spawnSync("bash", ["--version"], { encoding: "utf8" }).status === 0;

/** A workflow with one job and the given steps, in the block style Actions workflows use. */
function workflow(steps) {
  const lines = [
    "name: Probe",
    "on: push",
    "jobs:",
    "  quality:",
    "    runs-on: ubuntu-24.04",
    "    steps:",
  ];
  for (const step of steps) {
    lines.push(`      - id: ${step.id}`);
    if (step.run !== undefined) {
      lines.push("        run: |", ...step.run.split("\n").map((line) => `          ${line}`));
    }
    if (step.uses !== undefined) lines.push(`        uses: ${step.uses}`);
  }
  return `${lines.join("\n")}\n`;
}

/** Runs the gate command on a workflow in a temporary directory; returns its exit and output. */
function gate(t, steps, step, { env = process.env, bash } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-ci-gate-")));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "quality.yml");
  fs.writeFileSync(file, workflow(steps));
  let output = "";
  const exit = main(["--workflow", file, "--job", "quality", "--step", step, "--root", dir], {
    env,
    bash,
    write: (text) => (output += text),
  });
  return { exit, output };
}

describe("findStep", () => {
  const text = workflow([
    { id: "format", run: "composer lint" },
    { id: "pinned", uses: "actions/checkout@0000000000000000000000000000000000000000" },
    { id: "expression", run: 'echo "${{ github.sha }}"' },
  ]);

  test("finds a step by id in the named job", () => {
    assert.equal(findStep(text, { job: "quality", step: "format" }).run, "composer lint");
  });

  test("refuses a missing step, another job, a step without run: and an expression", () => {
    assert.throws(() => findStep(text, { job: "quality", step: "lint" }), /has no step "lint"/);
    assert.throws(() => findStep(text, { job: "build", step: "format" }), CiGateError);
    assert.throws(() => findStep(text, { job: "quality", step: "pinned" }), /no run: command/);
    assert.throws(
      () => findStep(text, { job: "quality", step: "expression" }),
      /only Actions can evaluate/,
    );
  });
});

describe("the gate command", { skip: HAS_BASH ? false : "bash is not installed" }, () => {
  test("passes the step's exit code through, with a verdict line naming job and step", (t) => {
    assert.deepEqual(gate(t, [{ id: "ok", run: "echo fine" }], "ok"), {
      exit: 0,
      output: "ci quality/ok: the step passed\n--- step stdout\nfine\n",
    });
    const failed = gate(t, [{ id: "lint", run: "echo bad >&2\nexit 1" }], "lint");
    assert.deepEqual(failed, {
      exit: 1,
      output: "ci quality/lint: the step failed (exit 1)\n--- step stderr\nbad\n",
    });
    assert.equal(gate(t, [{ id: "crash", run: "exit 3" }], "crash").exit, 3);
  });

  test("runs bash as Actions does: -e and pipefail, in the root, without GITHUB_ACTIONS", (t) => {
    assert.equal(gate(t, [{ id: "e", run: "false\necho after" }], "e").exit, 1);
    assert.equal(gate(t, [{ id: "pipe", run: "false | true" }], "pipe").exit, 1);
    const env = { ...process.env, GITHUB_ACTIONS: "true" };
    const probe = gate(
      t,
      [
        {
          id: "env",
          run: 'test -z "${GITHUB_ACTIONS+set}"\ntest "$CI" = true\ntest -f quality.yml',
        },
      ],
      "env",
      { env },
    );
    assert.equal(probe.exit, 0, probe.output);
  });

  test("a usage error, a missing workflow or a missing shell is exit 2", (t) => {
    let output = "";
    const write = (text) => (output += text);
    assert.equal(main(["--workflow"], { write }), 2);
    assert.match(output, /^ci-gate: usage:/);
    assert.equal(
      main(["--workflow", "/no/such.yml", "--job", "j", "--step", "s", "--root", "."], { write }),
      2,
    );
    const missing = gate(t, [{ id: "ok", run: "true" }], "ok", { bash: "no-such-bash-csf" });
    assert.equal(missing.exit, 2);
    assert.match(missing.output, /cannot run bash for step "ok"/);
  });
});

describe("the kit's Laravel workflow", () => {
  const text = fs.readFileSync(WORKFLOW, "utf8");
  const steps = parseWorkflowSteps(text).filter((step) => step.job === "laravel-quality");

  test("runs each member of the kit's composer check as a step of its own, in order", () => {
    const { scripts } = readJson(path.join(TEMPLATES, "laravel", "composer.merge.json"));
    // The audit needs the network, so it runs in CI only, after the check members (ADR 0084).
    assert.equal(steps.at(-1).id, "audit");
    assert.equal(steps.at(-1).run, "composer audit --locked --no-dev");
    assert.ok(
      !Object.values(scripts)
        .flat()
        .some((command) => /composer audit/.test(command)),
    );
    const checks = steps.filter((step) => step.id !== undefined && step.id !== "audit");
    const stepOf = { lint: "format", analyse: "analyse", standard: "standard", test: "test" };
    assert.deepEqual(
      checks.map((step) => step.id),
      scripts.check.map((member) => stepOf[member.slice(1)]),
    );
    for (const step of checks) {
      assert.equal(step.name, step.id, "the step's name is its gate id");
      const member = Object.keys(stepOf).find((key) => stepOf[key] === step.id);
      assert.equal(step.run.split("\n")[0], `composer ${member}`);
    }
    assert.match(
      steps.find((step) => step.id === "standard").run,
      /check-baselines phpstan --base "\$BASE_SHA"/,
      "a pull request's budget is compared with its base",
    );
  });

  test("pins every action to a commit, reads with a read-only token and keeps no credentials", () => {
    for (const step of parseWorkflowSteps(text).filter((entry) => entry.uses)) {
      assert.match(step.uses, /^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/, step.uses);
    }
    assert.match(text, /^permissions:\n {2}contents: read$/m);
    assert.match(text, /persist-credentials: false/);
    assert.doesNotMatch(text, /secrets\./);
  });
});

/** Why the laravel host cannot run here, or null when it can. */
function unavailable() {
  const php = spawnSync("php", ["--version"], { encoding: "utf8" });
  if (php.status !== 0) return "PHP is not installed";
  if (!fs.existsSync(path.join(HARNESS_DIR, "laravel", "vendor", "autoload.php"))) {
    return "the laravel host's dependencies are not installed (composer install in test/harness/laravel)";
  }
  if (!HAS_BASH) return "bash is not installed";
  return null;
}
const MISSING = unavailable();
const SKIP = MISSING !== null && !REQUIRED ? MISSING : false;

const php = (lines) => `<?php\n\ndeclare(strict_types=1);\n\n${lines.join("\n")}\n`;
const LOCAL_PHPSTAN = (lines) =>
  ["includes:", "    - phpstan.neon.dist", "", "parameters:", ...lines, ""].join("\n");

/**
 * Per gate, the cases beyond the fixture matrix. A case that shows an evasion quotes the
 * registry's words for it in `evades`.
 */
const CASES = {
  "BE-002": [
    {
      name: "a file Pint would reformat",
      files: {
        "app/Support/Money.php": php([
          "namespace App\\Support;",
          "",
          "final class Money",
          "{",
          "    public static function cents(int $amount): int { return $amount * 100; }",
          "}",
        ]),
      },
      exit: 1,
      // Pint prints JSON, with escaped slashes, when it detects a coding agent.
      output: ["Money.php"],
    },
    {
      evades: "exclude, notPath or notName settings in pint.json, which leave files out of the run",
      files: {
        "pint.json": JSON.stringify({
          preset: "laravel",
          rules: { declare_strict_types: true },
          exclude: ["app/Legacy"],
        }),
        "app/Legacy/Money.php": php([
          "namespace App\\Legacy;",
          "",
          "final class Money",
          "{",
          "    public static function cents(int $amount):int{ return $amount*100; }",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      evades: "a preset other than laravel, or a rule of the preset turned off, in pint.json",
      files: {
        "pint.json": JSON.stringify({
          preset: "laravel",
          rules: { declare_strict_types: true, binary_operator_spaces: false },
        }),
        "app/Support/Money.php": php([
          "namespace App\\Support;",
          "",
          "final class Money",
          "{",
          "    public static function cents(int $amount): int",
          "    {",
          "        return $amount*100;",
          "    }",
          "}",
        ]),
      },
      exit: 0,
    },
  ],
  "BE-003": [
    {
      name: "a property without a type",
      files: {
        "app/Support/Cart.php": php([
          "namespace App\\Support;",
          "",
          "final class Cart",
          "{",
          "    public $items = [];",
          "}",
        ]),
      },
      exit: 1,
      output: ["missingType.property"],
    },
    {
      evades: "an error hidden by an existing ignoreErrors pattern broad enough to match it",
      files: {
        "phpstan.neon": LOCAL_PHPSTAN([
          "    ignoreErrors:",
          "        - '#has no return type specified#'",
        ]),
        "app/Support/Totals.php": php([
          "namespace App\\Support;",
          "",
          "final class Totals",
          "{",
          "    /** @param list<int> $amounts */",
          "    public static function sum(array $amounts)",
          "    {",
          "        return array_sum($amounts);",
          "    }",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      evades:
        "a parameter, return or property declared mixed, which PHPStan accepts as typed below level 9",
      files: {
        "app/Support/Totals.php": php([
          "namespace App\\Support;",
          "",
          "final class Totals",
          "{",
          "    public mixed $last = null;",
          "",
          "    public static function first(mixed $values): mixed",
          "    {",
          "        return is_array($values) ? reset($values) : $values;",
          "    }",
          "}",
        ]),
      },
      exit: 0,
    },
  ],
};

describe("the ci gates' cases", () => {
  for (const [ruleId, cases] of Object.entries(CASES)) {
    test(`${ruleId}: each evasion the registry lists has a case, and each such case passes`, () => {
      const rule = RULES.find((candidate) => candidate.id === ruleId);
      assert.equal(rule.gate.kind, "ci");
      const shown = cases.filter((entry) => entry.evades !== undefined);
      assert.deepEqual(
        shown.map((entry) => entry.evades),
        rule.evasions,
      );
      for (const { exit } of shown) assert.equal(exit, 0);
    });
  }
});

describe("the kit's Laravel workflow steps on the laravel host", { skip: SKIP }, () => {
  let dir = null;
  let workdir = null;

  before(async () => {
    assert.equal(MISSING, null, MISSING ?? "");
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-ci-gates-")));
    workdir = path.join(dir, "app");
    const host = loadHost("laravel", { harnessDir: HARNESS_DIR, root: REPO_ROOT });
    await buildWorkdir({
      host,
      layers: [],
      workdir,
      env: process.env,
      repoRoot: REPO_ROOT,
      timeoutMs: 60_000,
    });
  });

  after(() => {
    if (dir !== null) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  /** Write `files` into the work directory and return a function that restores it. */
  function apply(files) {
    const restore = [];
    for (const [rel, text] of Object.entries(files)) {
      const file = path.join(workdir, ...rel.split("/"));
      let created = file;
      while (!fs.existsSync(path.dirname(created))) created = path.dirname(created);
      const previous = fs.existsSync(file) ? fs.readFileSync(file) : null;
      restore.push(() => {
        if (previous !== null) fs.writeFileSync(file, previous);
        else fs.rmSync(created, { recursive: true, force: true });
      });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    return () => restore.reverse().forEach((undo) => undo());
  }

  for (const [ruleId, cases] of Object.entries(CASES)) {
    const rule = RULES.find((candidate) => candidate.id === ruleId);
    describe(`${ruleId} (step ${rule.gate.id})`, () => {
      test("passes on the host as adoption leaves it", () => {
        let output = "";
        const exit = main(
          [
            "--workflow",
            WORKFLOW,
            "--job",
            rule.gate.discriminator,
            "--step",
            rule.gate.id,
            "--root",
            workdir,
          ],
          { write: (text) => (output += text) },
        );
        assert.equal(exit, 0, output);
      });

      for (const { name, evades, files, exit, output: needles = [] } of cases) {
        test(evades ?? name, () => {
          const restore = apply(files);
          try {
            let output = "";
            const status = main(
              [
                "--workflow",
                WORKFLOW,
                "--job",
                rule.gate.discriminator,
                "--step",
                rule.gate.id,
                "--root",
                workdir,
              ],
              { write: (text) => (output += text) },
            );
            assert.equal(status, exit, output);
            for (const needle of needles) {
              assert.ok(output.includes(needle), `the output has ${needle}:\n${output}`);
            }
          } finally {
            restore();
          }
        });
      }
    });
  }
});
