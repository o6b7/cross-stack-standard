/**
 * The shipped `laravel` host runs `pest` gates in a Laravel 13 API. These tests drive the real
 * host, with its installed vendor/ hard-linked into each work directory, through two real
 * registry rules with probe gate ids and probe fixtures. For one rule, a Pest test named after its
 * gate id passes on the clean layers and fails once the violation layer adds a file; for the
 * other, the violation layer makes the test throw. That proves the host's contract apart from
 * the kit's own gates: Pest runs only the named test and prints no rule id when it passes,
 * fixture classes load from the work directory, the JUnit report names the test, an error inside
 * the test is never a caught violation, and nothing writes through a link into the host.
 *
 * The host is a project in the state adopting the Laravel kit leaves it in: every work directory
 * gets the kit's own configuration and tests from the plugin, its composer.json and phpunit.xml
 * carry the kit's merges, and it installs the kit's gate package. A work directory with no
 * fixture layers passes the kit's `check` and `check:fast` scripts, the kit's gates included, and
 * so does one with SEC-014's clean overlay, which adds the kit's application templates as `adopt`
 * copies them into a project with a model that guards only its key.
 *
 * The host needs PHP and its installed dependencies (`composer install` in test/harness/laravel,
 * or a run of scripts/run-fixtures.mjs that selects a Laravel rule), and the check scripts need
 * Composer. Without them these tests skip; CROSS_STACK_REQUIRE_LARAVEL_HOST=1, set in CI's
 * fixtures job, turns the skip into a failure.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { loadLayer } from "../../../scripts/lib/fixtures/fixture-config.mjs";
import { loadHost } from "../../../scripts/lib/fixtures/host.mjs";
import { runFixtures } from "../../../scripts/lib/fixtures/runner.mjs";
import { buildWorkdir } from "../../../scripts/lib/fixtures/workdir.mjs";
import { REPO_ROOT, readJson, resultFor } from "./helpers.mjs";

const HARNESS_DIR = path.join(REPO_ROOT, "test", "harness");
const HOST_DIR = path.join(HARNESS_DIR, "laravel");
const KIT_FROM = "plugins/cross-stack-standard/templates/laravel";
const KIT_DIR = path.join(REPO_ROOT, ...KIT_FROM.split("/"));
const KIT_BIN = "plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
const PACKAGE = "o6b7/cross-stack-standard-laravel";
/** Its violation layer makes the probe fail. */
const CAUGHT = "BE-001";
/** Its violation layer makes the probe throw. */
const CRASHED = "SEC-001";
const REQUIRED = process.env.CROSS_STACK_REQUIRE_LARAVEL_HOST === "1";

/** Why the host cannot run here, or null when it can. */
function unavailable() {
  const php = spawnSync("php", ["--version"], { encoding: "utf8" });
  if (php.error || php.status !== 0) return "php is not on PATH";
  if (!fs.existsSync(path.join(HOST_DIR, "vendor", "autoload.php"))) {
    return "the laravel host has no vendor/: run composer install in test/harness/laravel";
  }
  return null;
}

const MISSING = unavailable();
const SKIP = MISSING !== null && !REQUIRED ? MISSING : false;
const composerVersion = spawnSync("composer", ["--version"], { encoding: "utf8" });
const NO_COMPOSER =
  composerVersion.error || composerVersion.status !== 0 ? "composer is not on PATH" : null;
const SKIP_CHECKS = NO_COMPOSER !== null && !REQUIRED ? NO_COMPOSER : false;

/** Attributes of the first `<phpunit>` element of an XML text, comments removed. */
function phpunitAttributes(xml) {
  const element = xml.replace(/<!--[\s\S]*?-->/g, "").match(/<phpunit\b([^>]*)>/);
  assert.ok(element, "the XML has a <phpunit> element");
  return Object.fromEntries(
    [...element[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
  );
}

/** Files below `dir`, as `/`-separated paths relative to it. */
function filesBelow(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
    .map((rel) => rel.split(path.sep).join("/"));
}

/** Write a file, creating its parent directories. */
function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

/** A Pest test file with strict types and one test. */
function pestFile(title, body) {
  return [
    "<?php",
    "",
    "declare(strict_types=1);",
    "",
    `test(${JSON.stringify(title)}, function () {`,
    ...body.map((line) => `    ${line}`),
    "});",
    "",
  ].join("\n");
}

/** The probe of the caught rule: a check of app/Probe/ only, not the rule's gate. */
const PROBE_BODY = [
  "$root = dirname(__DIR__, 2);",
  "expect((new ReflectionClass(App\\Probe\\Marker::class))->getFileName())",
  "    ->toStartWith($root.DIRECTORY_SEPARATOR);",
  "",
  "$loose = [];",
  "foreach (glob($root.'/app/Probe/*.php') as $file) {",
  "    if (! str_contains(file_get_contents($file), 'declare(strict_types=1);')) {",
  "        $loose[] = basename($file);",
  "    }",
  "}",
  "expect($loose)->toBe([]);",
];

const PHP_CLASS = (name, strict) =>
  [
    "<?php",
    "",
    ...(strict ? ["declare(strict_types=1);", ""] : []),
    "namespace App\\Probe;",
    "",
    `final class ${name}`,
    "{",
    "}",
    "",
  ].join("\n");

/**
 * A temporary registry holding the two real rules, and probe fixtures for them. Each rule's gate
 * is renamed to a probe gate id, so that the filter leaves the kit's own test for the rule out of
 * the run. The shared clean layer holds a marker class and a failing neighbour test that the
 * filter must leave out; each rule's clean overlay holds the test named after its probe gate id.
 */
function makeProbes(dir) {
  const registry = readJson(path.join(REPO_ROOT, "registry", "rules.json"));
  const rules = [CAUGHT, CRASHED].map((id) => {
    const rule = registry.rules.find((candidate) => candidate.id === id);
    assert.ok(rule, `${id} is in the registry`);
    assert.equal(rule.gate.kind, "pest", `${id} has a pest gate`);
    return { ...rule, gate: { ...rule.gate, id: `[${id}] the laravel host probe` } };
  });
  const [caught, crashed] = rules;
  const registryFile = path.join(dir, "registry", "rules.json");
  write(registryFile, `${JSON.stringify({ version: 1, rules }, null, 2)}\n`);

  const laravel = path.join(dir, "fixtures", "laravel");
  const hosts = `${JSON.stringify({ hosts: ["laravel"] })}\n`;
  write(path.join(laravel, "clean", "fixture.json"), hosts);
  write(path.join(laravel, "clean", "app", "Probe", "Marker.php"), PHP_CLASS("Marker", true));
  write(
    path.join(laravel, "clean", "tests", "Unit", "NeighbourTest.php"),
    pestFile("[BE-002] a neighbouring gate that the filter must not run", [
      "expect(true)->toBeFalse();",
    ]),
  );

  write(
    path.join(laravel, "clean-overlays", CAUGHT, "tests", "Unit", "ProbeTest.php"),
    pestFile(caught.gate.id, PROBE_BODY),
  );
  write(path.join(laravel, "violations", CAUGHT, "fixture.json"), hosts);
  write(path.join(laravel, "violations", CAUGHT, "app", "Probe", "Loose.php"), PHP_CLASS("Loose"));

  const crashTest = path.join("tests", "Unit", "CrashTest.php");
  write(
    path.join(laravel, "clean-overlays", CRASHED, crashTest),
    pestFile(crashed.gate.id, ["expect(true)->toBeTrue();"]),
  );
  write(path.join(laravel, "violations", CRASHED, "fixture.json"), hosts);
  write(
    path.join(laravel, "violations", CRASHED, crashTest),
    pestFile(crashed.gate.id, ["throw new RuntimeException('the gate crashed');"]),
  );
  return { registryFile, fixturesDir: path.join(dir, "fixtures") };
}

/** Every file under `dir` whose content changed after `since` (ms since the epoch). */
function changedSince(dir, since) {
  const changed = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && fs.statSync(full).mtimeMs > since) changed.push(full);
    }
  };
  walk(dir);
  return changed;
}

describe("the laravel host", () => {
  test("its definition runs only the named Pest test, in compact output, with a JUnit report", () => {
    const host = readJson(path.join(HOST_DIR, "host.json"));
    assert.deepEqual(host.gates.pest, {
      argv: [
        "php",
        "vendor/bin/pest",
        "--compact",
        "--filter",
        "{gateIdPattern}",
        "--log-junit",
        "junit.xml",
      ],
      env: { COLUMNS: "200" },
      junit: "junit.xml",
      failExitCodes: [1],
    });
    assert.deepEqual(host.gates.script, {
      argv: ["{node}", "{kitBin}", "{gateId}", ["{discriminator}"], "--root", "{workdir}"],
      failExitCodes: [1],
    });
    assert.equal(host.vars.kitBin, `{repoRoot}/${KIT_BIN}`);
    assert.deepEqual(host.copy.hardlink, ["vendor"]);
    assert.deepEqual(
      host.prepare.map(([program, flag]) => [program, flag]),
      [
        ["php", "-r"],
        ["php", "-r"],
        ["php", "-r"],
      ],
      "the autoloader resolves inside each work directory, so prepare only creates .env, " +
        "installs the project tool and copies the CI workflows",
    );
    assert.deepEqual(host.prepare[0], ["php", "-r", "touch('.env');"]);
    assert.equal(host.prepare[1].at(-1), "{kitBin}");
    assert.deepEqual(host.prepare[2].slice(3), [
      "{kitCiDir}/laravel.yml",
      "{kitCiDir}/quality.yml",
    ]);
    assert.match(
      host.prepare[2][2],
      /! file_exists\(\$to\)/,
      "a fixture layer's own workflow stays",
    );
    assert.equal(host.vars.kitCiDir, "{repoRoot}/plugins/cross-stack-standard/templates/ci");
    const composer = readJson(path.join(HOST_DIR, "composer.json"));
    assert.equal(composer.config["optimize-autoloader"], false);
    assert.ok(fs.existsSync(path.join(HOST_DIR, "composer.lock")), "the lockfile is committed");
  });

  test("its ci gate runs the step of the kit's Laravel workflow named after the gate id", () => {
    const host = readJson(path.join(HOST_DIR, "host.json"));
    assert.deepEqual(host.gates.ci, {
      argv: [
        "{node}",
        "{ciGate}",
        "--workflow",
        "{kitCi}",
        "--job",
        "{discriminator}",
        "--step",
        "{gateId}",
        "--root",
        "{workdir}",
      ],
      failExitCodes: [1],
    });
    assert.equal(host.vars.ciGate, "{repoRoot}/scripts/lib/fixtures/ci-gate.mjs");
    assert.equal(
      host.vars.kitCi,
      "{repoRoot}/plugins/cross-stack-standard/templates/ci/laravel.yml",
    );
  });

  test("each work directory gets the kit's files, of which the host keeps no copy", () => {
    const { kit } = readJson(path.join(HOST_DIR, "host.json"));
    assert.equal(kit.from, KIT_FROM);
    for (const rel of kit.paths) {
      const src = path.join(KIT_DIR, ...rel.split("/"));
      const files = fs.statSync(src).isDirectory()
        ? filesBelow(src).map((file) => `${rel}/${file}`)
        : [rel];
      assert.ok(files.length > 0, `the kit has ${rel}`);
      for (const file of files) {
        assert.ok(
          !fs.existsSync(path.join(HOST_DIR, ...file.split("/"))),
          `the host keeps no copy of the kit's ${file}`,
        );
      }
    }
  });

  test("its composer.json and phpunit.xml carry the kit's merges", () => {
    const composer = readJson(path.join(HOST_DIR, "composer.json"));
    const merge = readJson(path.join(KIT_DIR, "composer.merge.json"));
    for (const key of ["scripts", "scripts-descriptions"]) {
      for (const [name, value] of Object.entries(merge[key])) {
        assert.deepEqual(composer[key]?.[name], value, `composer.json ${key}.${name}`);
      }
    }
    const phpunit = fs.readFileSync(path.join(HOST_DIR, "phpunit.xml"), "utf8");
    const attributes = phpunitAttributes(phpunit);
    const kitMerge = fs.readFileSync(path.join(KIT_DIR, "phpunit.merge.xml"), "utf8");
    for (const [name, value] of Object.entries(phpunitAttributes(kitMerge))) {
      assert.equal(attributes[name], value, `phpunit.xml sets ${name}="${value}"`);
    }
    const envs = [...phpunit.matchAll(/<env\b[^>]*>/g)].map(([element]) => element);
    assert.ok(envs.length > 0, "phpunit.xml pins the testing environment");
    for (const env of envs) assert.match(env, /\sforce="true"/, env);
  });

  test("it installs the gate package from the kit's copy, whose extension PHPStan includes", () => {
    const composer = readJson(path.join(HOST_DIR, "composer.json"));
    const constraint = composer["require-dev"][PACKAGE];
    assert.ok(constraint, `${PACKAGE} is a development dependency`);
    const [repository] = composer.repositories;
    assert.equal(repository.type, "path");
    assert.equal(path.resolve(HOST_DIR, repository.url), path.join(KIT_DIR, "vendor", "laravel"));
    assert.equal(repository.options.versions[PACKAGE], constraint, "pinned to one version");
    const pkg = readJson(path.join(KIT_DIR, "vendor", "laravel", "composer.json"));
    assert.equal(pkg.name, PACKAGE);
    const includes = fs
      .readFileSync(path.join(KIT_DIR, "phpstan.neon.dist"), "utf8")
      .split("\n")
      .map((line) => line.trim());
    for (const include of pkg.extra.phpstan.includes) {
      assert.ok(includes.includes(`- vendor/${PACKAGE}/${include}`), `includes ${include}`);
    }
  });

  describe("with its dependencies installed", { skip: SKIP }, () => {
    let dir = null;
    let started = 0;
    let results = [];

    after(() => {
      if (dir !== null) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    });

    before(async () => {
      assert.equal(MISSING, null, MISSING ?? "");
      dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-laravel-")));
      const probes = makeProbes(dir);
      fs.mkdirSync(path.join(dir, "runs"));
      started = Date.now();
      const run = await runFixtures({
        root: REPO_ROOT,
        ...probes,
        harnessDir: HARNESS_DIR,
        tempDir: path.join(dir, "runs"),
        rules: [CAUGHT, CRASHED],
        skipSetup: true,
      });
      results = run.results;
    });

    test("a passing probe is clean, and the violation layer makes the named test fail", () => {
      const result = resultFor({ results }, CAUGHT, "laravel");
      assert.equal(result.ok, true, JSON.stringify(result, null, 2));
      assert.equal(result.clean.exitCode, 0);
      assert.equal(result.violation.exitCode, 1);
      assert.equal(result.violation.idPrinted, true);
      assert.deepEqual(result.violation.unexpectedIds, [], "the filter left the neighbour out");
      const { copy } = result.clean;
      assert.ok(copy.linked > 0 || copy.fallback !== null, JSON.stringify(copy));
    });

    test("an error inside the named test is never a caught violation", () => {
      const result = resultFor({ results }, CRASHED, "laravel");
      assert.equal(result.clean.ok, true, JSON.stringify(result.clean, null, 2));
      assert.equal(result.ok, false);
      assert.equal(result.violation.exitCode, 2);
      assert.match(result.violation.reasons.join("\n"), /exited 2, expected 1/);
    });

    test(
      "a work directory with no fixture layers passes the kit's check scripts",
      {
        skip: SKIP_CHECKS,
      },
      async () => {
        assert.equal(NO_COMPOSER, null, NO_COMPOSER ?? "");
        const host = loadHost("laravel", { harnessDir: HARNESS_DIR, root: REPO_ROOT });
        const workdir = path.join(dir, "adopted");
        await buildWorkdir({
          host,
          layers: [],
          workdir,
          env: process.env,
          repoRoot: REPO_ROOT,
          timeoutMs: 60_000,
        });
        assert.equal(
          fs.readFileSync(path.join(workdir, ".cross-stack", "bin", "cross-stack.mjs"), "utf8"),
          fs.readFileSync(path.join(REPO_ROOT, ...KIT_BIN.split("/")), "utf8"),
          "prepare installs the kit's project tool, which the kit's standard script runs",
        );
        for (const script of ["check:fast", "check"]) {
          const run = spawnSync("composer", ["run-script", script], {
            cwd: workdir,
            encoding: "utf8",
            env: { ...process.env, PAO_DISABLE: "1", NO_COLOR: "1", CI: "1" },
            timeout: 300_000,
          });
          assert.equal(
            run.status,
            0,
            `composer run-script ${script}:\n${run.stdout}\n${run.stderr}`,
          );
        }
      },
    );

    test(
      "the kit's application templates pass its check where SEC-014's clean overlay adds them",
      {
        skip: SKIP_CHECKS,
      },
      async () => {
        assert.equal(NO_COMPOSER, null, NO_COMPOSER ?? "");
        const host = loadHost("laravel", { harnessDir: HARNESS_DIR, root: REPO_ROOT });
        const layers = [
          ["clean", "clean"],
          ["cleanOverlay", "clean-overlays/SEC-014"],
        ].map(([role, rel]) =>
          loadLayer(path.join(REPO_ROOT, "test", "fixtures", "laravel", ...rel.split("/")), {
            role,
            label: `test/fixtures/laravel/${rel}`,
          }),
        );
        assert.deepEqual(layers[1].config.kit, ["app"]);
        const workdir = path.join(dir, "owned");
        await buildWorkdir({
          host,
          layers,
          workdir,
          env: process.env,
          repoRoot: REPO_ROOT,
          timeoutMs: 60_000,
        });
        for (const rel of fs.readdirSync(path.join(KIT_DIR, "app"), { recursive: true })) {
          const file = path.join("app", rel);
          if (fs.statSync(path.join(KIT_DIR, file)).isFile()) {
            assert.equal(
              fs.readFileSync(path.join(workdir, file), "utf8"),
              fs.readFileSync(path.join(KIT_DIR, file), "utf8"),
              `the work directory has the kit's ${file}`,
            );
          }
        }
        const run = spawnSync("composer", ["run-script", "check"], {
          cwd: workdir,
          encoding: "utf8",
          env: { ...process.env, PAO_DISABLE: "1", NO_COLOR: "1", CI: "1" },
          timeout: 300_000,
        });
        assert.equal(run.status, 0, `composer run-script check:\n${run.stdout}\n${run.stderr}`);
      },
    );

    test("no run writes into the host", () => {
      assert.deepEqual(changedSince(path.join(HOST_DIR, "vendor"), started), []);
      for (const name of ["junit.xml", ".phpunit.cache"]) {
        assert.ok(!fs.existsSync(path.join(HOST_DIR, name)), `${name} stays out of the host`);
      }
    });
  });
});
