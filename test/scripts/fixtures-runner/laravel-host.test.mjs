/**
 * The shipped `laravel` host runs `pest` gates in a Laravel 13 API. These tests drive the real
 * host, with its installed vendor/ hard-linked into each work directory, through two real
 * registry rules and probe fixtures. For one rule, a Pest test named after its gate id passes on
 * the clean layers and fails once the violation layer adds a file; for the other, the violation
 * layer makes the test throw. That proves the host's contract before its first gate ships: Pest
 * runs only the named test and prints no rule id when it passes, fixture classes load from the
 * work directory, the JUnit report names the test, an error inside the test is never a caught
 * violation, and nothing writes through a link into the host.
 *
 * The host needs PHP and its installed dependencies (`composer install` in test/harness/laravel,
 * or a run of scripts/run-fixtures.mjs that selects a Laravel rule). Without them these tests
 * skip; CROSS_STACK_REQUIRE_LARAVEL_HOST=1, set in CI's fixtures job, turns the skip into a
 * failure.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { runFixtures } from "../../../scripts/lib/fixtures/runner.mjs";
import { REPO_ROOT, readJson, resultFor } from "./helpers.mjs";

const HARNESS_DIR = path.join(REPO_ROOT, "test", "harness");
const HOST_DIR = path.join(HARNESS_DIR, "laravel");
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
 * A temporary registry holding the two real rules, and probe fixtures for them. The shared clean
 * layer holds a marker class and a failing neighbour test that the filter must leave out; each
 * rule's clean overlay holds the test named after its gate id.
 */
function makeProbes(dir) {
  const registry = readJson(path.join(REPO_ROOT, "registry", "rules.json"));
  const rules = [CAUGHT, CRASHED].map((id) => {
    const rule = registry.rules.find((candidate) => candidate.id === id);
    assert.ok(rule, `${id} is in the registry`);
    assert.equal(rule.gate.kind, "pest", `${id} has a pest gate`);
    return rule;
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
      junit: "junit.xml",
      failExitCodes: [1],
    });
    assert.deepEqual(host.copy.hardlink, ["vendor"]);
    assert.deepEqual(host.prepare, [], "the autoloader resolves inside each work directory");
    const composer = readJson(path.join(HOST_DIR, "composer.json"));
    assert.equal(composer.config["optimize-autoloader"], false);
    assert.ok(fs.existsSync(path.join(HOST_DIR, "composer.lock")), "the lockfile is committed");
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

    test("no run writes into the host", () => {
      assert.deepEqual(changedSince(path.join(HOST_DIR, "vendor"), started), []);
      for (const name of ["junit.xml", ".phpunit.cache"]) {
        assert.ok(!fs.existsSync(path.join(HOST_DIR, name)), `${name} stays out of the host`);
      }
    });
  });
});
