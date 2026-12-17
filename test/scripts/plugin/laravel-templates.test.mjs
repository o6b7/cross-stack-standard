/**
 * The kit's Laravel templates (plugins/cross-stack-standard/templates/laravel/) against the
 * decision records they implement: PHPStan's level, paths and report settings (ADR 0038), Pint's
 * one rule beyond its preset (ADR 0089), the PHPUnit flags (ADR 0039 and 0090), and the Composer
 * scripts that CI and the Stop gate run (ADR 0090, 0091 and 0020). The templates' README must
 * name every template, because upgrade reads the destinations of a template directory it does not
 * know from that directory's README. Whether the templates work in a Laravel app is tested on the
 * Laravel fixture host (test/scripts/fixtures-runner/laravel-host.test.mjs).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { REPO_ROOT, readJson } from "./helpers.mjs";

const KIT = path.join(REPO_ROOT, "plugins/cross-stack-standard/templates/laravel");

/** A template's text. */
function read(rel) {
  return fs.readFileSync(path.join(KIT, ...rel.split("/")), "utf8");
}

/** The items of the NEON list under the line `header`, each indented by `indent`. */
function neonItems(lines, header, indent) {
  const start = lines.indexOf(header);
  assert.notEqual(start, -1, `the file has "${header.trim()}"`);
  const items = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith(`${indent}- `)) break;
    items.push(line.slice(indent.length + 2));
  }
  return items;
}

/** Attributes of the first `<phpunit>` element of an XML text, comments removed. */
function phpunitAttributes(xml) {
  const element = xml.replace(/<!--[\s\S]*?-->/g, "").match(/<phpunit\b([^>]*)>/);
  assert.ok(element, "the XML has a <phpunit> element");
  return Object.fromEntries(
    [...element[1].matchAll(/([\w:-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
  );
}

describe("the kit's Laravel templates", () => {
  test("phpstan.neon.dist: Larastan and the package's rules at level 8 over four directories", () => {
    const lines = read("phpstan.neon.dist")
      .split("\n")
      .filter((line) => !line.startsWith("#"));
    assert.deepEqual(neonItems(lines, "includes:", "    "), [
      "vendor/larastan/larastan/extension.neon",
      "vendor/o6b7/cross-stack-standard-laravel/extension.neon",
    ]);
    assert.deepEqual(neonItems(lines, "    paths:", "        "), [
      "app",
      "database",
      "routes",
      "tests",
    ]);
    for (const setting of [
      "level: 8",
      "reportUnmatchedIgnoredErrors: true",
      "reportIgnoresWithoutComments: true",
    ]) {
      assert.ok(lines.includes(`    ${setting}`), `parameters set ${setting}`);
    }
  });

  test("pint.json: the laravel preset plus the rule that declares strict types", () => {
    assert.deepEqual(JSON.parse(read("pint.json")), {
      preset: "laravel",
      rules: { declare_strict_types: true },
    });
  });

  test("phpunit.merge.xml: an incomplete or a risky test fails the run, a skipped one does not", () => {
    assert.deepEqual(phpunitAttributes(read("phpunit.merge.xml")), {
      failOnIncomplete: "true",
      failOnRisky: "true",
    });
  });

  describe("composer.merge.json", () => {
    const merge = readJson(path.join(KIT, "composer.merge.json"));
    const { scripts } = merge;

    /** The commands a script runs, with every `@name` reference to another script expanded. */
    function commands(name, seen = []) {
      assert.ok(name in scripts, `the template defines the script ${name}`);
      assert.ok(!seen.includes(name), `the scripts do not refer to each other in a loop: ${name}`);
      return [scripts[name]].flat().flatMap((line) => {
        const ref = /^@([\w:-]+)$/.exec(line)?.[1];
        return ref ? commands(ref, [...seen, name]) : [line];
      });
    }

    test("check runs the format check, PHPStan and the tests, and no audit", () => {
      const check = commands("check");
      assert.ok(check.includes("pint --test"), "the format check");
      assert.ok(
        check.some((line) => /^phpstan analyse\b/.test(line)),
        "static analysis",
      );
      assert.ok(
        check.some((line) => /^@php artisan test\b/.test(line)),
        "the test suite",
      );
      for (const line of [...check, ...commands("check:fast")]) {
        // check-workflows quality-audit only reads the workflow that runs the audit.
        assert.doesNotMatch(
          line,
          /(?:^|\s)(?:composer|npm|pnpm|yarn|bun)(?:\s+npm)?\s+audit\b/,
          "audits need the network and run in CI only",
        );
      }
    });

    test("check:fast exists for the Stop gate and never runs coverage", () => {
      for (const line of commands("check:fast")) assert.doesNotMatch(line, /--coverage/);
    });

    test("the test script fails on an incomplete test, and nothing turns that off", () => {
      assert.ok(
        commands("test").some((line) =>
          /^@php artisan test\b.*\s--fail-on-incomplete\b/.test(line),
        ),
        "artisan test passes --fail-on-incomplete",
      );
      assert.doesNotMatch(JSON.stringify(scripts), /--do-not-fail-on-/);
    });

    test("analyse leaves the level and the paths to phpstan.neon.dist", () => {
      const [line, ...rest] = commands("analyse");
      assert.deepEqual(rest, []);
      assert.match(line, /^phpstan analyse\b/);
      assert.doesNotMatch(line, /\s(?:--level|-l|-c|--configuration)(?:[=\s]|$)/);
      assert.doesNotMatch(line, /\s(?:app|config|database|routes|src|tests)(?:\/|\s|$)/);
    });

    test("every script has a description", () => {
      assert.deepEqual(
        Object.keys(merge["scripts-descriptions"]).sort(),
        Object.keys(scripts).sort(),
      );
    });
  });

  test("the README's table names every template", () => {
    const readme = read("README.md");
    const table = readme.slice(0, readme.indexOf("\n## "));
    const rows = [...table.matchAll(/^\| `([^`]+)`/gm)].map(([, template]) => template);
    const templates = fs
      .readdirSync(KIT, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(KIT, path.join(entry.parentPath, entry.name)))
      .map((rel) => rel.split(path.sep).join("/"))
      .filter((rel) => rel !== "README.md");
    assert.ok(templates.length > 0);
    for (const template of templates) {
      const named = rows.some(
        (row) => row === template || (row.endsWith("/") && template.startsWith(row)),
      );
      assert.ok(named, `the README's table names ${template}`);
    }
    for (const row of rows) {
      assert.ok(
        templates.some((template) => template === row || template.startsWith(row)),
        `the README's row ${row} names a template that exists`,
      );
    }
  });
});
