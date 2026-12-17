/**
 * Tests for the plugin's kit installer (plugins/cross-stack-standard/scripts/kit.mjs and
 * lib/kit.mjs): the merges, the plan, what applying writes and records, and the status report.
 * They run against the plugin's real templates and a small Laravel-shaped project in a temporary
 * directory; no test starts Composer or PHP.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { run } from "../../../plugins/cross-stack-standard/scripts/kit.mjs";
import {
  ADOPTION_REASON,
  EXISTING_PHPSTAN_LEVEL,
  KitError,
  LARAVEL_PACKAGE,
  RECORD_PATH,
  applyAllowlists,
  applyKit,
  composerVersion,
  kitHash,
  kitStatus,
  mergeComposer,
  mergePhpunit,
  phpunitMergeAttributes,
  planAllowlists,
  planKit,
  renderExistingPhpstan,
  renderExistingPint,
  renderQualityWorkflow,
} from "../../../plugins/cross-stack-standard/scripts/lib/kit.mjs";
import { BIN_TEMPLATE, REPO_ROOT, VERSION, readJson, runNode, tempDir, write } from "./helpers.mjs";

const PLUGIN_ROOT = path.join(REPO_ROOT, "plugins/cross-stack-standard");
const TEMPLATES = path.join(PLUGIN_ROOT, "templates");
const KIT_SCRIPT = path.join(PLUGIN_ROOT, "scripts/kit.mjs");
const PINNED = composerVersion(VERSION);
const TOOL = ".cross-stack/bin/cross-stack.mjs";
const STRICT_TYPES_TEST = "tests/Unit/CrossStackStandard/StrictTypesTest.php";

const template = (relative) => fs.readFileSync(path.join(TEMPLATES, relative), "utf8");
const KIT_COMPOSER = JSON.parse(template("laravel/composer.merge.json"));

/** The composer.json of a new Laravel app with Pest, as the installer leaves it. */
const SKELETON_COMPOSER = `{
    "$schema": "https://getcomposer.org/schema.json",
    "name": "laravel/laravel",
    "type": "project",
    "keywords": ["laravel", "framework"],
    "require": {
        "php": "^8.3",
        "laravel/framework": "^13.0"
    },
    "require-dev": {
        "laravel/pint": "^1.27",
        "pestphp/pest": "^5.0",
        "pestphp/pest-plugin-laravel": "^5.0"
    },
    "scripts": {
        "dev": "php artisan serve",
        "test": [
            "@php artisan config:clear --ansi @no_additional_args",
            "@php artisan test"
        ]
    },
    "config": {
        "sort-packages": true
    },
    "minimum-stability": "stable"
}
`;

const SKELETON_PHPUNIT = `<?xml version="1.0" encoding="UTF-8"?>
<phpunit xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
         xsi:noNamespaceSchemaLocation="vendor/phpunit/phpunit/phpunit.xsd"
         bootstrap="vendor/autoload.php"
         colors="true"
>
    <testsuites>
        <testsuite name="Unit">
            <directory>tests/Unit</directory>
        </testsuite>
    </testsuites>
    <php>
        <!-- <env name="DB_CONNECTION" value="sqlite"/> -->
        <env name="APP_ENV" value="testing"/>
        <env name="CACHE_STORE" value="array" force="false"/>
    </php>
</phpunit>
`;

const manifest = (extra = {}) => ({ version: VERSION, tracks: ["laravel"], tier: 1, ...extra });

/** A Laravel-shaped project: the manifest, composer.json and phpunit.xml, in `dir` of the root. */
function laravelProject(t, { dir = ".", files = {}, manifestExtra = {} } = {}) {
  const root = tempDir(t, "cross-stack-kit-");
  const at = (name) => path.join(root, dir, name);
  write(
    path.join(root, ".cross-stack/standard.json"),
    manifest({ ...(dir === "." ? {} : { trackRoots: { laravel: dir } }), ...manifestExtra }),
  );
  write(at("composer.json"), SKELETON_COMPOSER);
  write(at("phpunit.xml"), SKELETON_PHPUNIT);
  for (const [relative, content] of Object.entries(files))
    write(path.join(root, relative), content);
  return root;
}

const plan = (root, options = {}) => planKit({ pluginRoot: PLUGIN_ROOT, root, ...options });
const action = (kitPlan, file) => kitPlan.actions.find((entry) => entry.path === file);
const states = (kitPlan) =>
  Object.fromEntries(kitPlan.actions.map((entry) => [entry.path, entry.state]));
const read = (root, relative) => fs.readFileSync(path.join(root, relative), "utf8");

describe("composerVersion", () => {
  test("turns a SemVer version into one Composer accepts", () => {
    assert.equal(composerVersion("1.2.3"), "1.2.3");
    assert.equal(composerVersion("0.2.0-dev.0"), "0.2.0-dev");
    assert.equal(composerVersion("0.2.0-dev"), "0.2.0-dev");
    assert.equal(composerVersion("0.3.0-rc.2"), "0.3.0-RC2");
    assert.equal(composerVersion("0.3.0-rc"), "0.3.0-RC1");
    assert.equal(composerVersion("1.0.0-beta.3"), "1.0.0-beta3");
  });

  test("refuses what it cannot pin", () => {
    for (const version of ["", "1.2", "v1.2.3", "1.2.3-nightly.1", "1.2.3+build"]) {
      assert.throws(() => composerVersion(version), KitError, version);
    }
  });
});

describe("kitHash", () => {
  test("hashes text on LF line endings and leaves binary content alone", () => {
    assert.equal(kitHash(Buffer.from("a\r\nb\r\n")), kitHash(Buffer.from("a\nb\n")));
    assert.notEqual(kitHash(Buffer.from("a\nb\n")), kitHash(Buffer.from("a\nb")));
    const binary = Buffer.from([0, 13, 10, 255]);
    assert.notEqual(kitHash(binary), kitHash(Buffer.from([0, 10, 255])));
    assert.match(kitHash(binary), /^[0-9a-f]{64}$/);
  });
});

describe("the seeds", () => {
  test("an existing project's PHPStan configuration starts lower and includes a baseline", () => {
    const kit = template("laravel/phpstan.neon.dist");
    const rendered = renderExistingPhpstan(kit);
    assert.match(rendered, new RegExp(`^ +level: ${EXISTING_PHPSTAN_LEVEL}$`, "m"));
    assert.doesNotMatch(rendered, /^ +level: 8$/m);
    assert.match(
      rendered,
      /- vendor\/o6b7\/cross-stack-standard-laravel\/extension\.neon\n {4}- phpstan-baseline\.neon\n/,
    );
    assert.equal(rendered.split("\n").length, kit.split("\n").length + 1);
    assert.throws(() => renderExistingPhpstan("parameters:\n    level: 5\n"), KitError);
  });

  test("an existing project's pint.json leaves out the rule that rewrites every file", () => {
    const rendered = JSON.parse(renderExistingPint(template("laravel/pint.json")));
    assert.deepEqual(rendered, { preset: "laravel" });
    const kept = JSON.parse(
      renderExistingPint('{"preset":"laravel","rules":{"declare_strict_types":true,"x":true}}'),
    );
    assert.deepEqual(kept, { preset: "laravel", rules: { x: true } });
  });

  test("the calling workflow gets one job for each app, with its directory", () => {
    const kit = template("ci/quality.yml");
    assert.equal(renderQualityWorkflow(kit, ["."]), kit);
    const nested = renderQualityWorkflow(kit, ["api"]);
    assert.ok(nested.startsWith(kit));
    assert.ok(nested.endsWith("    with:\n      working-directory: api\n"));
    const two = renderQualityWorkflow(kit, ["apps/api", "my app"]);
    assert.match(two, /\n {2}laravel:\n[\s\S]*working-directory: apps\/api\n\n {2}laravel-2:\n/);
    assert.ok(two.endsWith('      working-directory: "my app"\n'));
    assert.throws(() => renderQualityWorkflow("jobs: {}\n", ["."]), KitError);
  });
});

describe("mergeComposer", () => {
  const merge = (text, options = {}) =>
    mergeComposer(text, { kit: KIT_COMPOSER, prefix: "", version: PINNED, ...options });

  test("adds the kit's scripts, the path repository and the gate package", () => {
    const result = merge(SKELETON_COMPOSER);
    const composer = JSON.parse(result.text);
    assert.deepEqual(result.changes, [
      "adds the scripts lint, format, analyse, standard, baseline:update, check, check:fast",
      "replaces the scripts test",
      "adds the path repository .cross-stack/vendor/laravel",
      `requires ${LARAVEL_PACKAGE} ${PINNED} for development`,
    ]);
    assert.deepEqual(result.conflicts, []);
    assert.deepEqual(composer.scripts.test, KIT_COMPOSER.scripts.test);
    assert.equal(composer.scripts.dev, "php artisan serve");
    assert.deepEqual(composer.scripts["check:fast"], KIT_COMPOSER.scripts["check:fast"]);
    assert.equal(
      composer["scripts-descriptions"].check,
      KIT_COMPOSER["scripts-descriptions"].check,
    );
    assert.deepEqual(composer.repositories, [
      {
        type: "path",
        url: ".cross-stack/vendor/laravel",
        options: { versions: { [LARAVEL_PACKAGE]: PINNED } },
      },
    ]);
    assert.equal(composer["require-dev"][LARAVEL_PACKAGE], PINNED);
    assert.deepEqual(result.missingPackages, ["larastan/larastan"]);
    assert.equal(result.directPhpunit, false);
  });

  test("keeps the file's indentation, key order, one-line lists and package order", () => {
    const { text } = merge(SKELETON_COMPOSER);
    assert.match(text, /^ {4}"keywords": \["laravel", "framework"\],$/m);
    assert.deepEqual(Object.keys(JSON.parse(text)).slice(0, 5), [
      "$schema",
      "name",
      "type",
      "keywords",
      "require",
    ]);
    assert.deepEqual(Object.keys(JSON.parse(text)["require-dev"]), [
      "laravel/pint",
      LARAVEL_PACKAGE,
      "pestphp/pest",
      "pestphp/pest-plugin-laravel",
    ]);
    const twoSpaces = merge('{\n  "name": "a/b",\n  "require-dev": {"z/z": "1"}\n}\n').text;
    assert.match(twoSpaces, /^ {2}"scripts": \{$/m);
    // Without sort-packages the package goes last, as `composer require --no-sort` would add it.
    assert.deepEqual(Object.keys(JSON.parse(twoSpaces)["require-dev"]), ["z/z", LARAVEL_PACKAGE]);
  });

  test("a second merge changes nothing", () => {
    const once = merge(SKELETON_COMPOSER);
    const twice = merge(once.text);
    assert.deepEqual(twice.changes, []);
    assert.equal(twice.text, once.text);
  });

  test("keeps a script the project defines differently, and reports it", () => {
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer.scripts.lint = "pint --test --parallel";
    composer.scripts.test = "pest --parallel";
    composer["scripts-descriptions"] = { lint: "Ours." };
    const result = merge(JSON.stringify(composer, null, 4));
    assert.deepEqual(result.conflicts, ["lint", "test"]);
    const merged = JSON.parse(result.text);
    assert.equal(merged.scripts.lint, "pint --test --parallel");
    assert.equal(merged.scripts.test, "pest --parallel");
    assert.equal(merged["scripts-descriptions"].lint, "Ours.");
    assert.equal(merged["scripts-descriptions"].test, undefined);

    const taken = merge(JSON.stringify(composer, null, 4), { replaceScripts: new Set(["lint"]) });
    assert.deepEqual(taken.conflicts, ["test"]);
    assert.equal(JSON.parse(taken.text).scripts.lint, "pint --test");
    assert.equal(JSON.parse(taken.text)["scripts-descriptions"].lint, "Ours.");
  });

  test("a string script equal to the kit's one-line list is the same script", () => {
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer.scripts.lint = ["pint --test"];
    assert.deepEqual(merge(JSON.stringify(composer, null, 4)).conflicts, []);
  });

  test("an app in a subdirectory reaches the tool and the package through the prefix", () => {
    const result = merge(SKELETON_COMPOSER, { prefix: "../../" });
    const composer = JSON.parse(result.text);
    assert.equal(composer.repositories[0].url, "../../.cross-stack/vendor/laravel");
    for (const line of composer.scripts.standard) {
      assert.match(line, /^node \.\.\/\.\.\/\.cross-stack\/bin\/cross-stack\.mjs check-/);
    }
    assert.match(composer.scripts["baseline:update"][1], /^node \.\.\/\.\.\/\.cross-stack\//);
    assert.deepEqual(merge(result.text, { prefix: "../../" }).changes, []);
  });

  test("adds to the project's repositories, as a list or as an object", () => {
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer.repositories = [{ type: "vcs", url: "https://example.test/a.git" }];
    const listed = JSON.parse(merge(JSON.stringify(composer, null, 4)).text).repositories;
    assert.equal(listed.length, 2);
    assert.equal(listed[0].type, "vcs");
    composer.repositories = { ours: { type: "vcs", url: "https://example.test/a.git" } };
    const named = JSON.parse(merge(JSON.stringify(composer, null, 4)).text).repositories;
    assert.deepEqual(Object.keys(named), ["ours", "cross-stack-standard-laravel"]);
  });

  test("a newer kit re-pins the repository and the requirement, and nothing else", () => {
    const once = merge(SKELETON_COMPOSER).text;
    const result = merge(once, { version: "9.9.9" });
    assert.deepEqual(result.changes, [
      "pins the path repository .cross-stack/vendor/laravel at 9.9.9",
      `requires ${LARAVEL_PACKAGE} 9.9.9 for development`,
    ]);
    const composer = JSON.parse(result.text);
    assert.equal(composer.repositories.length, 1);
    assert.equal(composer.repositories[0].options.versions[LARAVEL_PACKAGE], "9.9.9");
    assert.equal(composer["require-dev"][LARAVEL_PACKAGE], "9.9.9");
  });

  test("names the development packages the project lacks, and a direct PHPUnit", () => {
    const result = merge(
      '{"require": {"laravel/framework": "^13.0"}, "require-dev": {"phpunit/phpunit": "^12.5"}}',
    );
    assert.deepEqual(result.missingPackages, [
      "pestphp/pest",
      "pestphp/pest-plugin-laravel",
      "larastan/larastan",
      "laravel/pint",
    ]);
    assert.equal(result.directPhpunit, true);
  });

  test("refuses a composer.json it cannot read", () => {
    assert.throws(() => merge("{"), KitError);
    assert.throws(() => merge("[]"), KitError);
    assert.throws(() => merge('{"scripts": []}'), /scripts is not an object/);
    assert.throws(() => merge('{"repositories": "x"}'), /repositories is neither/);
    assert.throws(() => merge('{"require-dev": []}'), /require-dev is not an object/);
  });
});

describe("mergePhpunit", () => {
  const attributes = phpunitMergeAttributes(template("laravel/phpunit.merge.xml"));

  test("reads the attributes of the kit's root element, not its comment", () => {
    assert.deepEqual(attributes, { failOnIncomplete: "true", failOnRisky: "true" });
    assert.throws(() => phpunitMergeAttributes("<!-- <phpunit a='1'/> -->"), KitError);
  });

  test("sets the attributes on the root element and forces each env, keeping the rest", () => {
    const result = mergePhpunit(SKELETON_PHPUNIT, attributes);
    assert.deepEqual(result.changes, [
      'sets failOnIncomplete="true" and failOnRisky="true" on <phpunit>',
      'sets force="true" on 2 <env> elements',
    ]);
    assert.match(
      result.text,
      /\n {9}colors="true"\n {9}failOnIncomplete="true"\n {9}failOnRisky="true"\n>/,
    );
    assert.match(result.text, /<env name="APP_ENV" value="testing" force="true"\/>/);
    assert.match(result.text, /<env name="CACHE_STORE" value="array" force="true"\/>/);
    assert.match(result.text, /<!-- <env name="DB_CONNECTION" value="sqlite"\/> -->/);
    const untouched = (text) => text.replace(/\s+(?:failOn\w+|force)="\w+"/g, "");
    assert.equal(untouched(result.text), untouched(SKELETON_PHPUNIT));
  });

  test("a second merge changes nothing", () => {
    const once = mergePhpunit(SKELETON_PHPUNIT, attributes);
    const twice = mergePhpunit(once.text, attributes);
    assert.deepEqual(twice.changes, []);
    assert.equal(twice.text, once.text);
  });

  test("corrects a weaker value and handles a one-line root element", () => {
    const result = mergePhpunit(
      '<phpunit colors="true" failOnRisky="false"><php><env name="A" value="1"></env></php></phpunit>',
      attributes,
    );
    assert.equal(
      result.text,
      '<phpunit colors="true" failOnRisky="true" failOnIncomplete="true"><php><env name="A" value="1" force="true"></env></php></phpunit>',
    );
    assert.throws(() => mergePhpunit("<testsuites/>", attributes), KitError);
  });
});

describe("planKit and applyKit", () => {
  test("a new project gets the kit's files, the merges and a record", (t) => {
    const root = laravelProject(t);
    const first = plan(root);
    assert.equal(first.version, VERSION);
    assert.deepEqual(first.apps, ["."]);
    const by = states(first);
    assert.equal(by[TOOL], "create");
    assert.equal(by[STRICT_TYPES_TEST], "create");
    assert.equal(by["tests/Unit/ArchTest.php"], "create");
    assert.equal(by[".cross-stack/vendor/laravel/composer.json"], "create");
    assert.equal(by["tests/Pest.php"], "create");
    assert.equal(by["phpstan.neon.dist"], "create");
    assert.equal(by["pint.json"], "create");
    assert.equal(by[".github/workflows/laravel.yml"], "create");
    assert.equal(by[".github/workflows/quality.yml"], "create");
    assert.equal(by["composer.json"], "merge");
    assert.equal(by["phpunit.xml"], "merge");
    assert.equal(by["phpstan-baseline.neon"], undefined);
    assert.equal(by[".cross-stack/standard.json"], undefined);
    assert.equal(by["app/Http/Middleware/StripServerOwnedFields.php"], undefined);
    assert.deepEqual(first.decisions, []);
    assert.deepEqual(first.needs, [
      "composer.json: the kit's scripts and tests need larastan/larastan as development packages",
    ]);
    assert.deepEqual(first.next, [
      "composer require --dev larastan/larastan --with-all-dependencies",
      "composer run-script format",
      "composer run-script check",
    ]);
    // Planning writes nothing.
    assert.equal(fs.existsSync(path.join(root, TOOL)), false);
    assert.equal(read(root, "composer.json"), SKELETON_COMPOSER);

    const { written, removed } = applyKit(first);
    assert.deepEqual(removed, []);
    assert.ok(written.includes(RECORD_PATH));
    assert.equal(read(root, STRICT_TYPES_TEST), template(`laravel/${STRICT_TYPES_TEST}`));
    assert.equal(read(root, "phpstan.neon.dist"), template("laravel/phpstan.neon.dist"));
    assert.equal(read(root, "pint.json"), template("laravel/pint.json"));
    assert.equal(read(root, ".github/workflows/quality.yml"), template("ci/quality.yml"));
    assert.equal(JSON.parse(read(root, "composer.json"))["require-dev"][LARAVEL_PACKAGE], PINNED);

    const record = readJson(path.join(root, RECORD_PATH));
    assert.equal(record.version, VERSION);
    assert.equal(
      record.files[STRICT_TYPES_TEST],
      kitHash(fs.readFileSync(path.join(root, STRICT_TYPES_TEST))),
    );
    assert.ok(Object.hasOwn(record.files, TOOL));
    assert.ok(Object.hasOwn(record.files, ".github/workflows/laravel.yml"));
    // Seeds and merged files are the project's own, so the record leaves them out.
    for (const own of ["phpstan.neon.dist", "pint.json", "tests/Pest.php", "composer.json"]) {
      assert.equal(Object.hasOwn(record.files, own), false, own);
    }
    assert.deepEqual(Object.keys(record.files), Object.keys(record.files).toSorted());
  });

  test("a second run changes nothing", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    const again = plan(root);
    const writing = again.actions.filter((entry) => !["current", "keep"].includes(entry.state));
    assert.deepEqual(writing, []);
    assert.deepEqual(applyKit(again), { written: [], removed: [] });
    // With Larastan now absent from the needs only when the project requires it.
    assert.equal(again.next[0], "composer require --dev larastan/larastan --with-all-dependencies");
  });

  test("with every development package present, the next command updates the gate package", (t) => {
    const root = laravelProject(t);
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer["require-dev"]["larastan/larastan"] = "^3.0";
    write(path.join(root, "composer.json"), JSON.stringify(composer, null, 4));
    const first = plan(root);
    assert.deepEqual(first.needs, []);
    assert.equal(first.next[0], `composer update ${LARAVEL_PACKAGE}`);
  });

  test("an existing project starts PHPStan lower, with a baseline and a recorded floor", (t) => {
    const root = laravelProject(t);
    const first = plan(root, { mode: "existing" });
    const by = states(first);
    assert.equal(by["phpstan-baseline.neon"], "create");
    assert.equal(by[".cross-stack/standard.json"], "merge");
    assert.ok(first.next.includes("composer run-script baseline:update"));
    applyKit(first);
    assert.match(read(root, "phpstan.neon.dist"), /^ +level: 6$/m);
    assert.match(read(root, "phpstan.neon.dist"), /- phpstan-baseline\.neon\n/);
    assert.deepEqual(JSON.parse(read(root, "pint.json")), { preset: "laravel" });
    const written = readJson(path.join(root, ".cross-stack/standard.json"));
    assert.equal(written.rules["BE-004"].minLevel, 6);
    assert.equal(written.tier, 1);
    // The floor is recorded once; a later run keeps the manifest and the seeds.
    const again = states(plan(root, { mode: "existing" }));
    assert.equal(again[".cross-stack/standard.json"], undefined);
    assert.equal(again["phpstan.neon.dist"], "keep");
    assert.equal(again["pint.json"], "keep");
  });

  test("a project's own PHPStan configuration is kept, and its level sets the floor", (t) => {
    const cases = [
      ["9", 9, []],
      ["8", null, []],
      ["max", 10, []],
      ["5", 6, [/raise the level from 5 to 6/]],
    ];
    for (const [level, floor, extraNeeds] of cases) {
      const root = laravelProject(t, {
        files: { "phpstan.neon": `parameters:\n    level: ${level}\n    paths:\n        - app\n` },
      });
      const first = plan(root, { mode: "existing" });
      assert.equal(action(first, "phpstan.neon").state, "keep", level);
      assert.equal(action(first, "phpstan.neon.dist"), undefined, level);
      // Its errors of today need a baseline, which the configuration must include.
      assert.equal(action(first, "phpstan-baseline.neon").state, "create", level);
      assert.ok(
        first.needs.some((need) => /^phpstan\.neon: include vendor\/o6b7\//.test(need)),
        level,
      );
      assert.ok(
        first.needs.some((need) => /^phpstan\.neon: include phpstan-baseline\.neon, /.test(need)),
        level,
      );
      for (const pattern of extraNeeds) assert.ok(first.needs.some((need) => pattern.test(need)));
      applyKit(first);
      assert.equal(
        read(root, "phpstan.neon"),
        `parameters:\n    level: ${level}\n    paths:\n        - app\n`,
      );
      const rules = readJson(path.join(root, ".cross-stack/standard.json")).rules;
      assert.equal(rules?.["BE-004"]?.minLevel ?? null, floor, level);
    }
  });

  test("a project's own PHPStan baseline is kept, under any name", (t) => {
    const root = laravelProject(t, {
      files: {
        "phpstan.neon": "includes:\n    - build/phpstan.baseline.neon\nparameters:\n    level: 6\n",
      },
    });
    const first = plan(root, { mode: "existing" });
    assert.equal(action(first, "phpstan-baseline.neon"), undefined);
    assert.equal(
      first.needs.some((need) => need.includes("include phpstan-baseline.neon")),
      false,
    );
    // A new project has no errors to record, so it gets no baseline either.
    assert.equal(action(plan(root), "phpstan-baseline.neon"), undefined);
  });

  test("an existing project moves as few locked packages as it can", (t) => {
    const root = laravelProject(t);
    write(
      path.join(root, "composer.json"),
      JSON.stringify(
        {
          require: { "laravel/framework": "^13.0" },
          "require-dev": { "phpunit/phpunit": "^12.5" },
          config: { "allow-plugins": { "php-http/discovery": true } },
        },
        null,
        4,
      ),
    );
    const existing = plan(root, { mode: "existing" });
    assert.deepEqual(existing.next, [
      "composer config allow-plugins.pestphp/pest-plugin true",
      "composer require --dev pestphp/pest pestphp/pest-plugin-laravel larastan/larastan laravel/pint --with-all-dependencies --minimal-changes",
      "composer run-script format",
      "composer run-script baseline:update",
      "composer run-script check",
    ]);
    assert.ok(existing.needs.some((need) => /requires phpunit\/phpunit itself/.test(need)));
    assert.equal(
      plan(root).next[1],
      "composer require --dev pestphp/pest pestphp/pest-plugin-laravel larastan/larastan laravel/pint --with-all-dependencies",
    );
    // A project that already trusts the plugin, or every plugin, is not asked to again.
    for (const allow of [{ "pestphp/pest-plugin": true }, true]) {
      write(
        path.join(root, "composer.json"),
        JSON.stringify({ require: {}, config: { "allow-plugins": allow } }),
      );
      assert.match(plan(root).next[0], /^composer require --dev /);
    }
  });

  test("with nothing to write and every package in place, nothing is left to run", (t) => {
    const root = laravelProject(t);
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer["require-dev"]["larastan/larastan"] = "^3.0";
    write(path.join(root, "composer.json"), JSON.stringify(composer, null, 4));
    const first = plan(root);
    assert.equal(first.next.length, 3);
    applyKit(first);
    assert.deepEqual(plan(root).next, []);
    fs.rmSync(path.join(root, STRICT_TYPES_TEST));
    assert.equal(plan(root).next.length, 3);
  });

  test("a floor the manifest already holds is never rewritten", (t) => {
    const root = laravelProject(t, { manifestExtra: { rules: { "BE-004": { minLevel: 9 } } } });
    assert.equal(action(plan(root, { mode: "existing" }), ".cross-stack/standard.json"), undefined);
  });

  test("a new project that already has the files keeps its own", (t) => {
    const root = laravelProject(t, {
      files: {
        "pint.json": '{"preset":"psr12"}\n',
        "tests/Pest.php": "<?php\n",
        ".github/workflows/quality.yml": "name: ours\n",
        "tests/Unit/ArchTest.php": "<?php // ours\n",
      },
    });
    const first = plan(root);
    const by = states(first);
    assert.equal(by["pint.json"], "keep");
    assert.equal(by["tests/Pest.php"], "keep");
    assert.equal(by[".github/workflows/quality.yml"], "keep");
    assert.equal(by["tests/Unit/ArchTest.php"], "edited");
    assert.match(
      action(first, "tests/Unit/ArchTest.php").detail,
      /exists and is not the kit's file; kept/,
    );
    assert.deepEqual(first.decisions, [
      "tests/Unit/ArchTest.php exists and is not the kit's file: keep it, or take the kit's with --replace tests/Unit/ArchTest.php",
    ]);
    applyKit(first);
    assert.equal(read(root, "tests/Unit/ArchTest.php"), "<?php // ours\n");
    assert.equal(read(root, "pint.json"), '{"preset":"psr12"}\n');
    // An unrecorded file stays unrecorded, so the next run asks again instead of replacing it.
    const record = readJson(path.join(root, RECORD_PATH));
    assert.equal(Object.hasOwn(record.files, "tests/Unit/ArchTest.php"), false);
    assert.equal(states(plan(root))["tests/Unit/ArchTest.php"], "edited");

    const taken = plan(root, { replace: ["./tests/Unit/ArchTest.php"] });
    assert.equal(states(taken)["tests/Unit/ArchTest.php"], "replace");
    applyKit(taken);
    assert.equal(
      read(root, "tests/Unit/ArchTest.php"),
      template("laravel/tests/Unit/ArchTest.php"),
    );
    assert.equal(states(plan(root))["tests/Unit/ArchTest.php"], "current");
  });

  test("a kit file the project edited is kept until the user takes the kit's", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    const installed = readJson(path.join(root, RECORD_PATH)).files[STRICT_TYPES_TEST];
    fs.appendFileSync(path.join(root, STRICT_TYPES_TEST), "// ours\n");
    const next = plan(root);
    assert.equal(action(next, STRICT_TYPES_TEST).state, "edited");
    assert.match(action(next, STRICT_TYPES_TEST).detail, /edited since the kit installed it; kept/);
    assert.equal(next.decisions.length, 1);
    assert.deepEqual(applyKit(next), { written: [], removed: [] });
    assert.match(read(root, STRICT_TYPES_TEST), /\/\/ ours\n$/);
    // The record keeps the installed hash, so the file still reads as edited.
    assert.equal(readJson(path.join(root, RECORD_PATH)).files[STRICT_TYPES_TEST], installed);
  });

  test("an older kit's untouched file is updated", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    // The state an older kit leaves: other content, with its hash in the record.
    const older = "<?php\n// an older kit's test\n";
    write(path.join(root, STRICT_TYPES_TEST), older);
    const record = readJson(path.join(root, RECORD_PATH));
    record.files[STRICT_TYPES_TEST] = kitHash(Buffer.from(older));
    write(path.join(root, RECORD_PATH), record);
    const next = plan(root);
    assert.equal(action(next, STRICT_TYPES_TEST).state, "update");
    assert.deepEqual(next.decisions, []);
    applyKit(next);
    assert.equal(read(root, STRICT_TYPES_TEST), template(`laravel/${STRICT_TYPES_TEST}`));
    assert.equal(states(plan(root))[STRICT_TYPES_TEST], "current");
  });

  test("line endings alone do not make a file edited", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    const crlf = read(root, STRICT_TYPES_TEST).replaceAll("\n", "\r\n");
    write(path.join(root, STRICT_TYPES_TEST), crlf);
    assert.equal(states(plan(root))[STRICT_TYPES_TEST], "current");
  });

  test("a file the kit no longer ships is removed when untouched and kept when edited", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    const gone = "tests/Unit/CrossStackStandard/RetiredTest.php";
    const edited = "tests/Unit/CrossStackStandard/RetiredEditedTest.php";
    const missing = "tests/Unit/CrossStackStandard/RetiredDeletedTest.php";
    write(path.join(root, gone), "<?php // retired\n");
    write(path.join(root, edited), "<?php // retired, then edited\n");
    const record = readJson(path.join(root, RECORD_PATH));
    record.files[gone] = kitHash(Buffer.from("<?php // retired\n"));
    record.files[edited] = kitHash(Buffer.from("<?php // retired\n"));
    record.files[missing] = kitHash(Buffer.from("<?php // retired\n"));
    write(path.join(root, RECORD_PATH), record);

    const next = plan(root);
    assert.equal(action(next, gone).state, "remove");
    assert.equal(action(next, edited).state, "edited");
    assert.equal(action(next, missing), undefined);
    assert.deepEqual(next.decisions, [
      `${edited} is no longer part of the kit and was edited: keep or delete it`,
    ]);
    assert.deepEqual(applyKit(next).removed, [gone]);
    assert.equal(fs.existsSync(path.join(root, gone)), false);
    assert.equal(fs.existsSync(path.join(root, edited)), true);
    const after = readJson(path.join(root, RECORD_PATH)).files;
    assert.equal(Object.hasOwn(after, gone), false);
    assert.equal(Object.hasOwn(after, missing), false);
    assert.equal(Object.hasOwn(after, edited), true);
  });

  test("an app in a subdirectory gets its files there and the workflow its directory", (t) => {
    const root = laravelProject(t, { dir: "api" });
    const first = plan(root);
    assert.deepEqual(first.apps, ["api"]);
    const by = states(first);
    assert.equal(by[TOOL], "create");
    assert.equal(by[`api/${STRICT_TYPES_TEST}`], "create");
    assert.equal(by["api/phpstan.neon.dist"], "create");
    assert.equal(by["api/composer.json"], "merge");
    assert.equal(by[".github/workflows/laravel.yml"], "create");
    assert.equal(by[STRICT_TYPES_TEST], undefined);
    assert.equal(
      first.next[0],
      "cd api && composer require --dev larastan/larastan --with-all-dependencies",
    );
    applyKit(first);
    const composer = JSON.parse(read(root, "api/composer.json"));
    assert.equal(composer.repositories[0].url, "../.cross-stack/vendor/laravel");
    assert.match(composer.scripts.standard[0], /^node \.\.\/\.cross-stack\/bin\/cross-stack\.mjs /);
    assert.match(
      read(root, ".github/workflows/quality.yml"),
      /\n {4}with:\n {6}working-directory: api\n$/,
    );
    assert.deepEqual(
      plan(root).actions.filter((entry) => !["current", "keep"].includes(entry.state)),
      [],
    );
  });

  test("the workflows are left to the user when the repository root is above the project", (t) => {
    const outer = tempDir(t, "cross-stack-kit-repo-");
    fs.mkdirSync(path.join(outer, ".git"));
    const root = path.join(outer, "services/app");
    write(path.join(root, ".cross-stack/standard.json"), manifest());
    write(path.join(root, "composer.json"), SKELETON_COMPOSER);
    write(path.join(root, "phpunit.xml"), SKELETON_PHPUNIT);
    const first = plan(root);
    assert.equal(
      first.actions.some((entry) => entry.path.startsWith(".github/")),
      false,
    );
    assert.ok(
      first.needs.some((need) =>
        /^the repository root is \.\.\/\.\., above the project root/.test(need),
      ),
    );
  });

  test("--app-templates seeds the middleware and the trait, where missing", (t) => {
    const root = laravelProject(t, {
      files: { "app/Http/Middleware/StripServerOwnedFields.php": "<?php // ours\n" },
    });
    const by = states(plan(root, { appTemplates: true }));
    assert.equal(by["app/Http/Middleware/StripServerOwnedFields.php"], "keep");
    assert.equal(by["app/Models/Concerns/StampsServerOwnedFields.php"], "create");
  });

  test("a web project gets the project tool and a note", (t) => {
    const root = tempDir(t, "cross-stack-kit-web-");
    write(path.join(root, ".cross-stack/standard.json"), manifest({ tracks: ["web", "mobile"] }));
    const first = plan(root);
    assert.deepEqual(
      first.actions.map((entry) => entry.path),
      [TOOL],
    );
    assert.deepEqual(first.notes, [
      "the kit has no files for the web track yet; its rules apply as guidance",
      "the kit has no files for the mobile track yet; its rules apply as guidance",
    ]);
    assert.deepEqual(first.next, []);
  });

  test("names what it cannot read or will not write", (t) => {
    const bare = tempDir(t, "cross-stack-kit-bare-");
    assert.throws(() => plan(bare), /\.cross-stack\/standard\.json not found/);

    const noComposer = tempDir(t, "cross-stack-kit-nocomposer-");
    write(path.join(noComposer, ".cross-stack/standard.json"), manifest());
    assert.throws(
      () => plan(noComposer),
      /composer\.json not found: the laravel track's directory/,
    );

    const outside = laravelProject(t, { manifestExtra: { trackRoots: { laravel: "../other" } } });
    assert.throws(() => plan(outside), /not a directory inside the project/);

    const root = laravelProject(t);
    assert.throws(
      () => plan(root, { replace: ["tests/Nope.php"] }),
      /--replace tests\/Nope\.php: the kit installs no such file/,
    );
    assert.throws(
      () => plan(root, { replaceScripts: ["deploy"] }),
      /--replace-script deploy: the kit has no Composer script/,
    );

    write(path.join(root, "phpunit.xml"), "<testsuites/>\n");
    assert.throws(() => plan(root), /phpunit\.xml has no <phpunit> element/);
  });

  test("reports a missing phpunit.xml as something the user must add", (t) => {
    const root = laravelProject(t);
    fs.rmSync(path.join(root, "phpunit.xml"));
    assert.ok(plan(root).needs.some((need) => /^phpunit\.xml: not found/.test(need)));
  });

  test("refuses a destination that is, or sits below, a symbolic link", (t) => {
    const root = laravelProject(t);
    const elsewhere = tempDir(t, "cross-stack-kit-elsewhere-");
    try {
      fs.symlinkSync(elsewhere, path.join(root, "tests"), "dir");
    } catch (error) {
      // Windows without the symlink privilege.
      if (error.code === "EPERM") return t.skip("symbolic links are not permitted here");
      throw error;
    }
    assert.throws(() => plan(root), /tests is a symbolic link; the kit writes only regular files/);
    assert.deepEqual(fs.readdirSync(elsewhere), []);
  });
});

describe("kitStatus", () => {
  test("lists each gated rule as missing before the kit is applied and installed after", (t) => {
    const root = laravelProject(t);
    const before = kitStatus({ pluginRoot: PLUGIN_ROOT, root });
    assert.equal(before.ok, false);
    assert.ok(before.gates.length >= 20);
    assert.deepEqual(
      before.gates.filter((gate) => gate.installed),
      [],
    );
    assert.ok(before.files.some((file) => file.path === TOOL && file.state === "create"));

    applyKit(plan(root));
    const after = kitStatus({ pluginRoot: PLUGIN_ROOT, root });
    assert.deepEqual(
      after.gates.filter((gate) => !gate.installed),
      [],
    );
    assert.deepEqual(after.files, []);
    assert.equal(after.ok, true);
    const rule = (id) => after.gates.find((gate) => gate.rule === id);
    assert.equal(rule("BE-001").where, STRICT_TYPES_TEST);
    assert.equal(rule("BE-001").enforcement, "FORCED");
    assert.equal(rule("PROC-014").where, "composer.json (the standard script)");
    assert.equal(rule("CI-008").where, "composer.json (the standard script)");
    assert.equal(rule("BE-002").where, ".github/workflows/laravel.yml");
    assert.equal(rule("SEC-003").where, "phpstan.neon.dist");
    // Hook gates run with the plugin and are not the kit's.
    assert.equal(rule("PROC-022"), undefined);
    // Every labelled rule with a kit gate is listed: none is silently left out.
    const labelled = readJson(path.join(PLUGIN_ROOT, "data/rules.json")).rules.filter(
      (entry) => entry.enforcement !== "REVIEW" && entry.gate && entry.gate.kind !== "hook",
    );
    assert.deepEqual(
      after.gates.map((gate) => gate.rule).toSorted(),
      labelled.map((entry) => entry.id).toSorted(),
    );
  });

  test("names the gate a project lost", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    fs.rmSync(path.join(root, STRICT_TYPES_TEST));
    const composer = JSON.parse(read(root, "composer.json"));
    composer.scripts.standard = composer.scripts.standard.filter(
      (line) => !line.includes("check-allowlists"),
    );
    write(path.join(root, "composer.json"), JSON.stringify(composer, null, 4));
    write(path.join(root, "phpstan.neon.dist"), "parameters:\n    level: 8\n");
    const status = kitStatus({ pluginRoot: PLUGIN_ROOT, root });
    assert.equal(status.ok, false);
    const lost = Object.fromEntries(
      status.gates.filter((gate) => !gate.installed).map((gate) => [gate.rule, gate.where]),
    );
    assert.equal(lost["BE-001"], "no kit test in the project names it");
    assert.equal(lost["PROC-014"], "the standard Composer script does not run check-allowlists");
    assert.match(lost["SEC-003"], /^no PHPStan configuration includes vendor\/o6b7\//);
    assert.equal(lost["PROC-001"], undefined);
    assert.deepEqual(
      status.files.map((file) => [file.path, file.state]),
      [[STRICT_TYPES_TEST, "create"]],
    );
  });

  test("names a Composer script the project keeps in place of the kit's", (t) => {
    const root = laravelProject(t);
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer.scripts.lint = "mago lint";
    write(path.join(root, "composer.json"), JSON.stringify(composer, null, 4));
    applyKit(plan(root));
    const status = kitStatus({ pluginRoot: PLUGIN_ROOT, root });
    assert.equal(status.ok, true);
    assert.equal(status.kept.length, 1);
    assert.match(status.kept[0], /^composer\.json: the project's own "lint" script differs/);
    const { code, out } = run(["status", "--root", root], { pluginRoot: PLUGIN_ROOT });
    assert.equal(code, 0);
    assert.match(
      out,
      /^note composer\.json: the project's own "lint" script differs from the kit's/m,
    );
  });

  test("an edited kit file is reported without failing the status", (t) => {
    const root = laravelProject(t);
    applyKit(plan(root));
    fs.appendFileSync(path.join(root, STRICT_TYPES_TEST), "// ours\n");
    const status = kitStatus({ pluginRoot: PLUGIN_ROOT, root });
    assert.equal(status.ok, true);
    assert.deepEqual(
      status.files.map((file) => [file.path, file.state]),
      [[STRICT_TYPES_TEST, "edited"]],
    );
  });
});

describe("planAllowlists and applyAllowlists", () => {
  const TODAY = "2026-12-05";
  const finding = (rule, match, message = "found") => JSON.stringify({ rule, match, message });

  /** A project with recorded findings; returns its root and the findings file. */
  function recorded(t, lines, options = {}) {
    const root = laravelProject(t, options);
    const findingsFile = path.join(tempDir(t, "cross-stack-kit-findings-"), "findings.jsonl");
    write(findingsFile, `${lines.join("\n")}\n`);
    return { root, findingsFile };
  }
  const LINES = [
    finding(
      "BE-001",
      "app/Models/User.php",
      "app/Models/User.php declares a namespace but not strict_types=1",
    ),
    finding("BE-001", "app/Http/Kernel.php"),
    finding("SEC-005", "GET api/ping", "GET api/ping has no authentication middleware"),
    // A second run appends the same findings again.
    finding("BE-001", "app/Models/User.php"),
    "",
  ];
  const entries = (root, file) => readJson(path.join(root, file)).entries;

  test("without a rule it counts the findings of each rule and plans no file", (t) => {
    const { root, findingsFile } = recorded(t, LINES);
    const result = planAllowlists({ root, findingsFile, today: TODAY });
    assert.deepEqual(result.summary, [
      { rule: "BE-001", findings: 2, listed: 0, add: 0, selected: false },
      { rule: "SEC-005", findings: 1, listed: 0, add: 0, selected: false },
    ]);
    assert.deepEqual(result.actions, []);
    assert.equal(result.notes.length, 1);
    assert.match(result.notes[0], /^SEC-005 lists API routes without authentication/);
    assert.deepEqual(applyAllowlists(result), []);
    assert.equal(fs.existsSync(path.join(root, ".cross-stack/allowlists")), false);
  });

  test("writes a dated entry for each finding of the rules it is given, and only those", (t) => {
    const { root, findingsFile } = recorded(t, LINES);
    const result = planAllowlists({
      root,
      findingsFile,
      rules: ["BE-001"],
      owner: "@api-team",
      expires: "2027-06-30",
      today: TODAY,
    });
    assert.deepEqual(result.summary[0], {
      rule: "BE-001",
      findings: 2,
      listed: 0,
      add: 2,
      selected: true,
    });
    assert.equal(fs.existsSync(path.join(root, ".cross-stack/allowlists")), false);
    assert.deepEqual(applyAllowlists(result), [".cross-stack/allowlists/BE-001.json"]);
    assert.deepEqual(readJson(path.join(root, ".cross-stack/allowlists/BE-001.json")), {
      rule: "BE-001",
      entries: [
        {
          match: "app/Models/User.php",
          reason: ADOPTION_REASON,
          expires: "2027-06-30",
          owner: "@api-team",
        },
        {
          match: "app/Http/Kernel.php",
          reason: ADOPTION_REASON,
          expires: "2027-06-30",
          owner: "@api-team",
        },
      ],
    });
    assert.equal(fs.existsSync(path.join(root, ".cross-stack/allowlists/SEC-005.json")), false);
    // The project tool accepts what was written.
    write(path.join(root, ".cross-stack/bin/cross-stack.mjs"), fs.readFileSync(BIN_TEMPLATE));
    const check = runNode(
      path.join(root, ".cross-stack/bin/cross-stack.mjs"),
      ["check-allowlists"],
      {
        cwd: root,
      },
    );
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.match(check.stdout, /1 file, 2 entries/);
  });

  test("keeps the entries an allowlist already has and adds only what is new", (t) => {
    const ours = {
      match: "app/Models/User.php",
      reason: "Ours.",
      expires: "2027-01-31",
      owner: "@me",
    };
    const { root, findingsFile } = recorded(t, LINES, {
      files: {
        ".cross-stack/allowlists/BE-001.json": {
          $schema: "https://example.test/allowlist.schema.json",
          rule: "BE-001",
          entries: [ours],
        },
      },
    });
    const options = {
      root,
      findingsFile,
      rules: ["BE-001"],
      owner: "@api-team",
      expires: "2027-06-30",
      today: TODAY,
    };
    const first = planAllowlists(options);
    assert.deepEqual(first.summary[0], {
      rule: "BE-001",
      findings: 2,
      listed: 1,
      add: 1,
      selected: true,
    });
    applyAllowlists(first);
    const document = readJson(path.join(root, ".cross-stack/allowlists/BE-001.json"));
    assert.equal(document.$schema, "https://example.test/allowlist.schema.json");
    assert.deepEqual(document.entries[0], ours);
    assert.deepEqual(
      document.entries.map((entry) => entry.match),
      ["app/Models/User.php", "app/Http/Kernel.php"],
    );
    // A second run has nothing to add and writes nothing.
    const second = planAllowlists(options);
    assert.deepEqual(second.actions, []);
    assert.equal(second.summary[0].listed, 2);
  });

  test("takes the reason it is given and the directory the manifest configures", (t) => {
    const { root, findingsFile } = recorded(t, LINES, {
      manifestExtra: { allowlistsDir: "config/allowlists/" },
    });
    const result = planAllowlists({
      root,
      findingsFile,
      rules: ["SEC-005"],
      owner: "security@example.test",
      expires: "2026-12-05",
      reason: "Public webhook; signature check lands with the gateway change.",
      today: TODAY,
    });
    assert.deepEqual(applyAllowlists(result), ["config/allowlists/SEC-005.json"]);
    assert.deepEqual(entries(root, "config/allowlists/SEC-005.json"), [
      {
        match: "GET api/ping",
        reason: "Public webhook; signature check lands with the gateway change.",
        expires: "2026-12-05",
        owner: "security@example.test",
      },
    ]);
  });

  test("refuses what check-allowlists would refuse", (t) => {
    const { root, findingsFile } = recorded(t, LINES, { manifestExtra: { allowlistMaxDays: 90 } });
    const base = {
      root,
      findingsFile,
      rules: ["BE-001"],
      owner: "@api-team",
      expires: "2027-01-31",
      today: TODAY,
    };
    const refuses = (overrides, pattern) =>
      assert.throws(
        () => planAllowlists({ ...base, ...overrides }),
        (error) => {
          assert.ok(error instanceof KitError);
          assert.match(error.message, pattern);
          return true;
        },
      );
    refuses({ owner: undefined }, /--owner is required/);
    refuses({ owner: "  " }, /--owner is required/);
    refuses({ reason: " " }, /--reason must not be empty/);
    refuses({ expires: undefined }, /--expires is required/);
    refuses({ expires: "2027-02-30" }, /--expires is required/);
    refuses({ expires: "2026-12-04" }, /--expires 2026-12-04 is in the past/);
    refuses(
      { expires: "2027-03-06" },
      /is 91 days ahead, and an entry may expire at most 90 days ahead/,
    );
    refuses({ rules: ["SEC-013"] }, /--rule SEC-013: the findings name no such rule/);
    assert.equal(planAllowlists({ ...base, expires: "2027-03-05" }).actions.length, 1);
    assert.equal(fs.existsSync(path.join(root, ".cross-stack/allowlists")), false);
  });

  test("refuses findings it cannot read, and an allowlist that is not the rule's", (t) => {
    const { root, findingsFile } = recorded(t, LINES);
    const missing = path.join(path.dirname(findingsFile), "none.jsonl");
    assert.throws(
      () => planAllowlists({ root, findingsFile: missing }),
      /no findings were recorded/,
    );
    for (const [line, pattern] of [
      ["not json", /line 1 is not JSON/],
      ['{"rule":"be-001","match":"a"}', /line 1 is not a finding with a rule and a match/],
      ['{"rule":"BE-001","match":""}', /line 1 is not a finding/],
      ['["BE-001","a"]', /line 1 is not a finding/],
    ]) {
      write(findingsFile, `${line}\n`);
      assert.throws(() => planAllowlists({ root, findingsFile }), pattern);
    }
    write(findingsFile, `${LINES.join("\n")}\n`);
    write(path.join(root, ".cross-stack/allowlists/BE-001.json"), { rule: "BE-002", entries: [] });
    assert.throws(
      () => planAllowlists({ root, findingsFile }),
      /\.cross-stack\/allowlists\/BE-001\.json is not the allowlist of BE-001/,
    );
  });
});

describe("the kit command", () => {
  test("allowlist prints the count of each rule, and writes only with --write", (t) => {
    const root = laravelProject(t);
    const findingsFile = path.join(root, "findings.jsonl");
    write(
      findingsFile,
      [
        JSON.stringify({ rule: "BE-001", match: "app/A.php", message: "a" }),
        JSON.stringify({ rule: "SEC-002", match: "GET /", message: "b" }),
        JSON.stringify({ rule: "SEC-002", match: "GET x", message: "c" }),
      ].join("\n"),
    );
    const cli = (...argv) =>
      run(["allowlist", "--root", root, ...argv], { cwd: root, pluginRoot: PLUGIN_ROOT });
    const summary = cli("--findings", "findings.jsonl");
    assert.equal(summary.code, 0);
    assert.deepEqual(summary.out.trimEnd().split("\n"), [
      "cross-stack-standard kit, allowlist",
      "BE-001   1 finding",
      "SEC-002  2 findings",
    ]);
    const options = [
      "--findings",
      findingsFile,
      "--rule",
      "SEC-002",
      "--owner",
      "@api",
      "--expires",
      "2099-01-01",
    ];
    assert.throws(() => cli(...options), /is \d+ days ahead/);
    options[options.length - 1] = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const planned = cli(...options);
    assert.match(planned.out, /^SEC-002 {2}2 findings; would add 2 entries$/m);
    assert.equal(fs.existsSync(path.join(root, ".cross-stack/allowlists")), false);
    const written = cli(...options, "--write");
    assert.match(written.out, /^cross-stack-standard kit, allowlist, written\n/);
    assert.match(written.out, /^SEC-002 {2}2 findings; added 2 entries$/m);
    assert.match(written.out, /^wrote {3}\.cross-stack\/allowlists\/SEC-002\.json$/m);
    assert.equal(
      readJson(path.join(root, ".cross-stack/allowlists/SEC-002.json")).entries.length,
      2,
    );
    const again = JSON.parse(cli(...options, "--write", "--json").out);
    assert.deepEqual(again.written, []);
    assert.deepEqual(again.summary[1], {
      rule: "SEC-002",
      findings: 2,
      listed: 2,
      add: 0,
      selected: true,
    });
    assert.throws(() => cli(), /allowlist needs --findings <file>/);
    assert.throws(() => cli("--findings", findingsFile, "--write"), /--write needs --rule <IDs>/);
  });

  const cli = (root, ...argv) => run([...argv, "--root", root], { pluginRoot: PLUGIN_ROOT });

  test("plan prints what apply would do and writes nothing", (t) => {
    const root = laravelProject(t);
    const { code, out } = cli(root, "plan");
    assert.equal(code, 0);
    const lines = out.trimEnd().split("\n");
    assert.equal(lines[0], `cross-stack-standard ${VERSION} kit, plan`);
    assert.ok(lines.includes(`create  ${TOOL}`));
    assert.ok(lines.includes(`create  ${STRICT_TYPES_TEST}`));
    assert.ok(
      lines.some((line) =>
        /^create {2}\.cross-stack\/vendor\/laravel\/ \(the gate package, \d+ files\)$/.test(line),
      ),
    );
    assert.equal(lines.filter((line) => line.includes(".cross-stack/vendor/laravel/")).length, 1);
    assert.ok(lines.some((line) => line.startsWith("merge   composer.json: adds the scripts ")));
    assert.ok(lines.some((line) => line.startsWith("need    composer.json: ")));
    assert.equal(lines.at(-1), "next    composer run-script check");
    assert.equal(fs.existsSync(path.join(root, TOOL)), false);
  });

  test("apply writes, and a second apply reports everything as current", (t) => {
    const root = laravelProject(t);
    const first = cli(root, "apply");
    assert.equal(first.code, 0);
    assert.match(
      first.out,
      new RegExp(`^cross-stack-standard ${VERSION.replaceAll(".", "\\.")} kit, applied\n`),
    );
    assert.match(first.out, /^created \.cross-stack\/bin\/cross-stack\.mjs$/m);
    assert.match(first.out, /^merged {2}phpunit\.xml: /m);
    assert.equal(fs.existsSync(path.join(root, RECORD_PATH)), true);
    const second = cli(root, "apply").out;
    assert.doesNotMatch(second, /^(?:created|updated|merged|replaced|removed) /m);
    assert.match(second, /^current \d+ files already as the kit has them$/m);
    assert.match(second, /^keep {4}phpstan\.neon\.dist: the project's own PHPStan configuration$/m);
  });

  test("--existing, --replace and --replace-script reach the plan", (t) => {
    const root = laravelProject(t, { files: { "tests/Unit/ArchTest.php": "<?php // ours\n" } });
    const composer = JSON.parse(SKELETON_COMPOSER);
    composer.scripts.lint = "pint --test --parallel";
    write(path.join(root, "composer.json"), JSON.stringify(composer, null, 4));
    const kept = cli(root, "plan", "--existing").out;
    assert.match(
      kept,
      /^edited {2}tests\/Unit\/ArchTest\.php: exists and is not the kit's file; kept$/m,
    );
    assert.match(kept, /^decide {2}tests\/Unit\/ArchTest\.php exists/m);
    assert.match(kept, /^decide {2}composer\.json: the project's own "lint" script differs/m);
    assert.match(kept, /^create {2}phpstan-baseline\.neon$/m);
    const taken = cli(
      root,
      "plan",
      "--replace",
      "tests/Unit/ArchTest.php",
      "--replace-script",
      "lint, test",
    ).out;
    assert.match(taken, /^replace tests\/Unit\/ArchTest\.php$/m);
    assert.doesNotMatch(taken, /^decide /m);
  });

  test("status exits 1 until the kit is applied, then 0", (t) => {
    const root = laravelProject(t);
    const before = cli(root, "status");
    assert.equal(before.code, 1);
    assert.match(
      before.out,
      /^miss BE-001 FORCED: pest \[BE-001\] .* \(no kit test in the project names it\)$/m,
    );
    assert.match(before.out, /^miss \.cross-stack\/bin\/cross-stack\.mjs: missing$/m);
    cli(root, "apply");
    const after = cli(root, "status");
    assert.equal(after.code, 0);
    assert.doesNotMatch(after.out, /^miss /m);
    assert.match(after.out, /^ok {3}BE-001 FORCED: pest \[BE-001\] /m);
    assert.match(
      after.out,
      /^kit: (\d+) of \1 kit gates installed, 0 kit files missing or outdated$/m,
    );
    fs.appendFileSync(path.join(root, STRICT_TYPES_TEST), "// ours\n");
    const edited = cli(root, "status");
    assert.equal(edited.code, 0);
    assert.match(
      edited.out,
      /^note tests\/Unit\/CrossStackStandard\/StrictTypesTest\.php: edited since the kit installed it; kept$/m,
    );
  });

  test("--json prints the plan without file contents, and the status", (t) => {
    const root = laravelProject(t);
    const planned = JSON.parse(cli(root, "plan", "--json").out);
    assert.equal(planned.applied, false);
    assert.equal(planned.mode, "new");
    assert.deepEqual(planned.apps, ["."]);
    assert.ok(planned.actions.every((entry) => !Object.hasOwn(entry, "content")));
    assert.ok(planned.actions.some((entry) => entry.path === TOOL && entry.state === "create"));
    const status = JSON.parse(cli(root, "status", "--json").out);
    assert.equal(status.ok, false);
    assert.ok(Array.isArray(status.gates));
  });

  test("a usage error, or a project it cannot read, exits 2 with the usage text", (t) => {
    const root = laravelProject(t);
    assert.throws(() => cli(root, "install"), /unknown command "install"/);
    assert.throws(() => cli(root), /no command/);
    assert.throws(() => cli(root, "plan", "extra"), /unexpected argument "extra"/);
    assert.throws(() => cli(root, "plan", "--nope"), /Unknown option/);
    const empty = tempDir(t, "cross-stack-kit-empty-");
    const result = runNode(KIT_SCRIPT, ["status", "--root", empty]);
    assert.equal(result.status, 2);
    assert.match(
      result.stderr,
      /^kit: \.cross-stack\/standard\.json not found\nUsage: node kit\.mjs /,
    );
    assert.equal(result.stdout, "");
  });

  test("runs from the command line against the working directory", (t) => {
    const root = laravelProject(t);
    const applied = runNode(KIT_SCRIPT, ["apply"], { cwd: root });
    assert.equal(applied.status, 0, applied.stderr);
    assert.match(applied.stdout, /kit, applied\n/);
    const status = runNode(KIT_SCRIPT, ["status"], { cwd: root });
    assert.equal(status.status, 0, status.stdout);
  });
});
