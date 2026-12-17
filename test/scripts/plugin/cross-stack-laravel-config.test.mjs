/**
 * Tests for the Laravel configuration checks of the kit's project tool
 * (templates/shared/cross-stack/bin/cross-stack.mjs): check-phpstan-config (BE-004 floor, BE-098
 * ignore comments), check-baselines phpstan (BE-005) and check-security-suites runner-flags
 * (BE-107). check-phpstan-config reads PHPStan's effective parameters; these tests pass their own
 * in place of `phpstan dump-parameters`, and the fixture matrix runs the real one in the laravel
 * host. Each evasion the registry lists for these rules has a case here that the check lets
 * through, so the list stays true.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  checkBaselines,
  checkPhpstanConfig,
  checkSecuritySuites,
  composerScriptCommands,
  laravelAppDirs,
  neonListItems,
  phpstanNarrowing,
  phpunitRootAttributes,
  restoreConsoleEscapes,
  splitCommandWords,
  UsageError,
} from "../../../plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
import { BIN_TEMPLATE, REPO_ROOT, readJson, runNode, tempDir, write } from "./helpers.mjs";

const RULES = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules;
const TODAY = "2026-11-25";

const KIT_SCRIPTS = {
  analyse: "phpstan analyse --no-progress --memory-limit=1G",
  test: [
    "@php artisan config:clear --ansi @no_additional_args",
    "@php artisan test --fail-on-incomplete",
  ],
};

const PHPUNIT = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<phpunit bootstrap="vendor/autoload.php"',
  '         failOnIncomplete="true"',
  '         failOnRisky="true">',
  "    <testsuites/>",
  "</phpunit>",
  "",
].join("\n");

const CONFIG = [
  "includes:",
  "    - vendor/larastan/larastan/extension.neon",
  "",
  "parameters:",
  "    level: 8",
  "    paths:",
  "        - app",
  "        - database",
  "        - routes",
  "        - tests",
  "    reportUnmatchedIgnoredErrors: true",
  "    reportIgnoresWithoutComments: true",
  "",
].join("\n");

/**
 * A scratch Laravel app at the project root (or under `app`), with the kit's scripts,
 * phpunit.xml and PHPStan configuration unless `files` replaces them.
 */
function project(
  t,
  {
    files = {},
    scripts = KIT_SCRIPTS,
    manifest = { version: "0.0.0", tracks: ["laravel"] },
    appDir = ".",
  } = {},
) {
  const root = tempDir(t, "cross-stack-laravel-config-");
  const at = (rel) => (appDir === "." ? rel : `${appDir}/${rel}`);
  const defaults = {
    [at("composer.json")]: { name: "acme/app", require: { "laravel/framework": "^13.0" }, scripts },
    [at("phpunit.xml")]: PHPUNIT,
    [at("phpstan.neon.dist")]: CONFIG,
    [at("app/Models/User.php")]: "<?php\n",
    [at("database/.gitkeep")]: "",
    [at("routes/api.php")]: "<?php\n",
    [at("tests/Pest.php")]: "<?php\n",
  };
  if (manifest !== null) defaults[".cross-stack/standard.json"] = manifest;
  for (const [rel, content] of Object.entries({ ...defaults, ...files })) {
    if (content !== null) write(path.join(root, rel), content);
  }
  return root;
}

/**
 * Stands in for `phpstan dump-parameters`: the parameters PHPStan would print for the kit's
 * configuration in the app, with `overrides` applied, paths made absolute as PHPStan makes them.
 */
function fakeDump(overrides = {}, config = "phpstan.neon.dist") {
  return (appAbs) => {
    const parameters = {
      level: 8,
      paths: ["app", "database", "routes", "tests"],
      excludePaths: { analyseAndScan: [], analyse: [] },
      reportUnmatchedIgnoredErrors: true,
      reportIgnoresWithoutComments: true,
      ignoreErrors: [],
      ...overrides,
    };
    parameters.paths = parameters.paths.map((entry) => path.join(appAbs, entry));
    const absolute = (entry) => path.join(appAbs, entry) + (entry.endsWith("/") ? "/" : "");
    parameters.excludePaths = {
      analyseAndScan: (parameters.excludePaths.analyseAndScan ?? []).map(absolute),
      analyse: (parameters.excludePaths.analyse ?? []).map(absolute),
    };
    return { parameters, config: path.join(appAbs, config) };
  };
}

const ids = (result) => result.findings.map((finding) => finding.id);
const messages = (result) =>
  result.findings.map((finding) => `${finding.path}:${finding.line} ${finding.message}`);

/** Runs git in `root`, failing the test on an error. */
function git(root, ...args) {
  const run = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  assert.equal(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
  return run.stdout.trim();
}

/** Makes `root` a git repository with one commit of everything in it; returns the commit. */
function commitAll(root, message = "chore: base") {
  if (!fs.existsSync(path.join(root, ".git"))) {
    git(root, "init", "-q");
    git(root, "config", "user.email", "fixture@example.invalid");
    git(root, "config", "user.name", "Fixture");
    git(root, "config", "commit.gpgsign", "false");
  }
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", message);
  return git(root, "rev-parse", "HEAD");
}

/** A PHPStan baseline in the format `--generate-baseline` writes, with these entry counts. */
function baseline(...counts) {
  const entries = counts.map((count, index) =>
    [
      "\t\t-",
      `\t\t\tmessage: '#^Error ${index}$#'`,
      "\t\t\tidentifier: test.error",
      ...(count === null ? [] : [`\t\t\tcount: ${count}`]),
      "\t\t\tpath: app/Models/User.php",
      "",
    ].join("\n"),
  );
  return `parameters:\n\tignoreErrors:\n${entries.join("\n")}`;
}

const WITH_BASELINE = CONFIG.replace(
  "    - vendor/larastan/larastan/extension.neon\n",
  "    - vendor/larastan/larastan/extension.neon\n    - phpstan-baseline.neon\n",
);

describe("helpers", () => {
  test("splitCommandWords keeps quoted words together", () => {
    assert.deepEqual(splitCommandWords(`phpstan analyse "app dir" --level='5' -c x`), [
      "phpstan",
      "analyse",
      "app dir",
      "--level=5",
      "-c",
      "x",
    ]);
    assert.deepEqual(splitCommandWords("  "), []);
    assert.deepEqual(splitCommandWords('a ""'), ["a", ""]);
  });

  test("composerScriptCommands follows references once and rewrites @php", () => {
    const scripts = {
      check: ["@lint", "@analyse", "@php artisan test", "@check"],
      lint: "pint --test",
      analyse: ["@stan"],
      stan: "phpstan analyse",
    };
    assert.deepEqual(composerScriptCommands(scripts, "check"), [
      { command: "pint --test", pointer: "/scripts/lint" },
      { command: "phpstan analyse", pointer: "/scripts/stan" },
      { command: "php artisan test", pointer: "/scripts/check/2" },
    ]);
    assert.deepEqual(composerScriptCommands(scripts, "missing"), []);
    assert.deepEqual(composerScriptCommands({ "a/b": "x" }, "a/b"), [
      { command: "x", pointer: "/scripts/a~1b" },
    ]);
  });

  test("phpstanNarrowing names each override of the configuration", () => {
    assert.deepEqual(phpstanNarrowing("phpstan analyse --no-progress --memory-limit=1G"), []);
    assert.deepEqual(phpstanNarrowing("php vendor/bin/phpstan analyse --memory-limit 1G"), []);
    assert.deepEqual(phpstanNarrowing("pint --test"), []);
    assert.deepEqual(phpstanNarrowing("phpstan list"), []);
    assert.deepEqual(
      phpstanNarrowing("vendor/bin/phpstan analyze -l5 app --level=4 --configuration=x.neon -c y"),
      ["-l", "the path app", "--level", "--configuration", "-c"],
    );
    assert.deepEqual(phpstanNarrowing("phpstan analyse --level 3 -cz.neon"), ["--level", "-c"]);
    assert.deepEqual(phpstanNarrowing("phpstan analyse --error-format raw -- app tests"), [
      "the path app",
      "the path tests",
    ]);
    assert.deepEqual(phpstanNarrowing("phpstan analyse @no_additional_args && echo done"), []);
  });

  test("neonListItems reads block and inline lists with their lines", () => {
    const text = [
      "parameters:",
      "\tignoreErrors:",
      "\t\t- '#^One$#'",
      "\t\t-",
      "\t\t\tmessage: '#^Two$#'",
      "\t\t\tcount: 2",
      "",
      "\t\t# a comment",
      "\t\t- {message: '#^Three$#', count: 3}",
      "\tlevel: 5",
      "includes: [a.neon, 'b.neon']",
    ].join("\n");
    const items = neonListItems(text, "ignoreErrors");
    assert.deepEqual(
      items.map((item) => item.line),
      [3, 4, 9],
    );
    assert.match(items[1].text, /count: 2/);
    assert.deepEqual(
      neonListItems(text, "includes").map((item) => item.text),
      ["a.neon", "'b.neon'"],
    );
    assert.deepEqual(neonListItems("ignoreErrors: []\n", "ignoreErrors"), []);
  });

  test("phpunitRootAttributes skips comments and reports the element's line", () => {
    const text =
      '<?xml version="1.0"?>\n<!-- <phpunit failOnRisky="false"> -->\n<phpunit\n  failOnRisky=\'true\'\n  a.b="c">\n</phpunit>\n';
    assert.deepEqual(phpunitRootAttributes(text), {
      attributes: { failOnRisky: "true", "a.b": "c" },
      line: 3,
    });
    assert.equal(phpunitRootAttributes("<root/>"), null);
  });

  test("laravelAppDirs reads the manifest's track roots, else detection", (t) => {
    const nested = project(t, {
      appDir: "api",
      manifest: {
        version: "0.0.0",
        tracks: ["laravel"],
        trackRoots: { laravel: ["api", "missing", "../out"] },
      },
    });
    assert.deepEqual(laravelAppDirs(nested), ["api"]);
    const detected = project(t, { appDir: "services/billing", manifest: null });
    assert.deepEqual(laravelAppDirs(detected), ["services/billing"]);
    const web = project(t, {
      manifest: { version: "0.0.0", tracks: ["web"] },
      files: { "composer.json": { name: "acme/tools", require: { php: "^8.4" } } },
    });
    assert.deepEqual(laravelAppDirs(web), []);
  });
});

describe("check-phpstan-config", () => {
  const run = (root, dump, extra = {}) =>
    checkPhpstanConfig({ root, dump, today: TODAY, ...extra });

  test("passes the kit's configuration", (t) => {
    const result = run(project(t), fakeDump());
    assert.deepEqual(result.findings, []);
    assert.equal(result.summary, "check-phpstan-config: the PHPStan floor holds in 1 Laravel app");
    assert.equal(result.details.minLevel, 8);
  });

  test("fails a level below the floor at the configuration's level line", (t) => {
    const result = run(project(t), fakeDump({ level: 5 }), { subCheck: "floor" });
    assert.deepEqual(messages(result), [
      "phpstan.neon.dist:5 level 5 is below the floor 8 (rules.BE-004.minLevel); the level only rises: fix the errors, or move them into the baseline",
    ]);
    assert.deepEqual(ids(result), ["check-phpstan-config:floor"]);
    assert.equal(result.summary, "check-phpstan-config:floor: 1 problem");
  });

  test("reads the floor from the manifest, and max meets any floor", (t) => {
    const manifest = (minLevel) => ({
      version: "0.0.0",
      tracks: ["laravel"],
      rules: { "BE-004": { minLevel } },
    });
    assert.deepEqual(
      run(project(t, { manifest: manifest(6) }), fakeDump({ level: 6 })).findings,
      [],
    );
    assert.deepEqual(run(project(t), fakeDump({ level: "max" })).findings, []);
    // A value the schema rejects falls back to the default, which check-standard-config reports.
    const invalid = run(project(t, { manifest: manifest(3) }), fakeDump({ level: 6 }));
    assert.match(messages(invalid)[0], /level 6 is below the floor 8/);
    assert.match(messages(run(project(t), fakeDump({ level: null })))[0], /sets no PHPStan level/);
  });

  test("fails an unanalysed directory that exists, and accepts a parent path", (t) => {
    const root = project(t);
    assert.deepEqual(messages(run(root, fakeDump({ paths: ["app", "database", "routes"] }))), [
      "phpstan.neon.dist:6 does not analyse tests; list tests under paths",
    ]);
    assert.deepEqual(run(root, fakeDump({ paths: ["."] })).findings, []);
    assert.equal(run(root, fakeDump({ paths: [] })).findings.length, 4, "no path analyses nothing");
    const noDatabase = project(t, { files: { "database/.gitkeep": null } });
    assert.deepEqual(run(noDatabase, fakeDump({ paths: ["app", "routes", "tests"] })).findings, []);
  });

  test("fails an exclusion without an entry in force, and an entry that excuses nothing", (t) => {
    const dump = fakeDump({ excludePaths: { analyseAndScan: ["app/Legacy"] } });
    assert.deepEqual(messages(run(project(t), dump)), [
      'phpstan.neon.dist:1 excludes app/Legacy from the analysis without an allowlist entry in force; add a dated entry whose match is "app/Legacy" to .cross-stack/allowlists/BE-004.json, or analyse it',
    ]);
    const allowlist = (entries) => ({
      ".cross-stack/allowlists/BE-004.json": { rule: "BE-004", entries },
    });
    const entry = (match, expires = "2027-01-31") => ({
      match,
      reason: "Being rewritten.",
      expires,
      owner: "team",
    });
    assert.deepEqual(
      run(project(t, { files: allowlist([entry("app/Legacy")]) }), dump).findings,
      [],
    );
    const expired = run(
      project(t, { files: allowlist([entry("app/Legacy", "2026-11-24")]) }),
      dump,
    );
    assert.match(messages(expired)[0], /without an allowlist entry in force/);
    const stale = run(
      project(t, { files: allowlist([entry("app/Legacy"), entry("app/Old")]) }),
      dump,
    );
    assert.deepEqual(messages(stale), [
      '.cross-stack/allowlists/BE-004.json:10 the entry for "app/Old" excuses no exclusion; remove it',
    ]);
  });

  test("fails unmatched ignores left unreported", (t) => {
    assert.deepEqual(messages(run(project(t), fakeDump({ reportUnmatchedIgnoredErrors: false }))), [
      "phpstan.neon.dist:11 turns reportUnmatchedIgnoredErrors off, so a baseline entry that no longer matches stays; set it to true",
    ]);
  });

  test("fails an analyse script that narrows the run, through references too", (t) => {
    const scripts = {
      analyse: ["@stan"],
      stan: "phpstan analyse app --level=5",
      test: KIT_SCRIPTS.test,
    };
    const result = run(project(t, { scripts }), fakeDump(), { subCheck: "floor" });
    assert.equal(result.findings.length, 1);
    assert.match(
      messages(result)[0],
      /^composer\.json:\d+ the analyse script passes the path app, --level to PHPStan, which overrides the configuration the floor reads; set them in phpstan\.neon\.dist instead$/,
    );
  });

  test("reports why the parameters could not be read, once per sub-check", (t) => {
    const result = run(project(t), () => ({ error: "PHPStan is not installed" }));
    assert.deepEqual(ids(result), [
      "check-phpstan-config:floor",
      "check-phpstan-config:ignore-comments",
    ]);
    assert.deepEqual(
      new Set(messages(result)),
      new Set(["composer.json:1 PHPStan is not installed"]),
    );
  });

  test("ignore-comments fails ignores without a reason and the line-wide forms", (t) => {
    const root = project(t, {
      files: {
        "app/Models/User.php": [
          "<?php",
          "// @phpstan-ignore-next-line",
          "$a = 1;",
          "$b = 2; // @phpstan-ignore-line",
          "$c = 3; // @phpstan-ignore variable.undefined (set by the framework)",
        ].join("\n"),
        "config/app.php": "<?php // @phpstan-ignore-line\n",
      },
    });
    const result = run(root, fakeDump({ reportIgnoresWithoutComments: false }), {
      subCheck: "ignore-comments",
    });
    assert.deepEqual(ids(result), Array(3).fill("check-phpstan-config:ignore-comments"));
    assert.deepEqual(messages(result), [
      "app/Models/User.php:2 @phpstan-ignore-next-line ignores every error on the line without naming one; write @phpstan-ignore <identifier> (<reason>) instead",
      "app/Models/User.php:4 @phpstan-ignore-line ignores every error on the line without naming one; write @phpstan-ignore <identifier> (<reason>) instead",
      "phpstan.neon.dist:12 turns reportIgnoresWithoutComments off, so an inline ignore needs no reason; set it to true",
    ]);
  });

  test("ignore-comments scans the files PHPStan analyses, as its FileFinder finds them", (t) => {
    const ignore = "<?php\n// @phpstan-ignore-next-line\n$a = 1;\n";
    const root = project(t, {
      files: {
        "app/vendor/Copied.php": ignore,
        "app/Templates/row.inc": ignore,
        "app/Templates/row.txt": ignore,
        "app/.cache/Compiled.php": ignore,
        "app/CVS/Old.php": ignore,
        "app/Legacy/Old.php": ignore,
        "app/Http/Stubs/Stub.php": ignore,
        "app/Http/Kept.php": ignore,
        "app/One/Two.php": ignore,
        "app/Only.php": ignore,
        "lib/Shared.php": ignore,
        "routes/console.php": ignore,
      },
    });
    fs.symlinkSync(path.join(root, "lib"), path.join(root, "app", "Linked"), "dir");
    fs.symlinkSync(path.join(root, "lib"), path.join(root, "app", "Again"), "dir");
    fs.symlinkSync(path.join(root, "app"), path.join(root, "app", "Loop"), "dir");
    const dump = fakeDump({
      paths: ["app", "database", "routes/console.php", "tests"],
      fileExtensions: ["php", "inc"],
      excludePaths: {
        analyseAndScan: ["app/Legacy", "app/Only.php", "app/Missing"],
        analyse: ["app/*Stub.php", "app/On*/", "app/Templates/row.[!i]nc"],
      },
    });
    const result = run(root, dump, { subCheck: "ignore-comments" });
    assert.deepEqual(
      result.findings.map((finding) => finding.path),
      [
        "app/Again/Shared.php",
        "app/Http/Kept.php",
        "app/Linked/Shared.php",
        "app/One/Two.php",
        "app/Templates/row.inc",
        "app/vendor/Copied.php",
        "routes/console.php",
      ],
      "each link is followed, a link back into the walk ends it, a * also matches /, and a " +
        "pattern ending in / matches no file",
    );
    const php = fakeDump({ paths: ["app/Templates", "app/Http"], fileExtensions: [] });
    assert.deepEqual(
      run(root, php, { subCheck: "ignore-comments" }).findings.map((finding) => finding.path),
      ["app/Http/Kept.php", "app/Http/Stubs/Stub.php"],
      "without fileExtensions PHPStan reads .php files",
    );
  });

  test("ignore-comments fails a directory it cannot list instead of passing it", (t) => {
    if (process.platform === "win32" || process.getuid?.() === 0) {
      t.skip("permissions do not stop this user from listing a directory");
      return;
    }
    const root = project(t, {
      files: { "app/Locked/Hidden.php": "<?php // @phpstan-ignore-line\n" },
    });
    const locked = path.join(root, "app", "Locked");
    fs.chmodSync(locked, 0o000);
    let result;
    try {
      result = run(root, fakeDump(), { subCheck: "ignore-comments" });
    } finally {
      fs.chmodSync(locked, 0o755);
    }
    assert.deepEqual(messages(result), [
      "app/Locked:1 cannot be listed, so it was not scanned for ignore comments",
    ]);
  });

  test("runs in each app the manifest names and passes a project without one", (t) => {
    const root = project(t, {
      appDir: "api",
      manifest: { version: "0.0.0", tracks: ["laravel"], trackRoots: { laravel: "api" } },
    });
    const result = run(root, fakeDump({ level: 7 }));
    assert.deepEqual(
      messages(result).map((line) => line.split(" ")[0]),
      ["api/phpstan.neon.dist:5"],
    );
    const none = run(
      project(t, {
        manifest: { version: "0.0.0", tracks: ["web"] },
        files: { "composer.json": {} },
      }),
      fakeDump(),
    );
    assert.deepEqual(none.findings, []);
    assert.equal(none.summary, "check-phpstan-config: no Laravel app; nothing to check");
  });

  test("reads a dump whose escaped angle brackets the console formatter unescaped", () => {
    // Symfony Console's formatter, which PHPStan prints the dump through, ends with this.
    const formatted = (text) => text.replaceAll("\\<", "<").replaceAll("\\>", ">");
    const parameters = {
      level: 6,
      ignoreErrors: [
        { message: "#^Collection\\<\\(int\\|string\\),mixed\\>\\:\\:flatMap\\(\\)$#", count: 2 },
        { message: 'a "quoted \\" <b> \\\\<c\\\\> and a trailing backslash \\', path: "app\\<x>" },
        "plain <info>text</info> \u00e9 \n",
      ],
    };
    for (const space of [undefined, 4]) {
      const json = JSON.stringify(parameters, null, space);
      const printed = formatted(json);
      assert.notEqual(printed, json);
      assert.throws(() => JSON.parse(printed), SyntaxError);
      assert.deepEqual(JSON.parse(restoreConsoleEscapes(printed)), parameters);
      // Valid JSON comes out as it went in.
      assert.equal(restoreConsoleEscapes(json), json);
    }
  });

  test("runs only the sub-check it is given", (t) => {
    const dump = fakeDump({ level: 1, reportIgnoresWithoutComments: false });
    assert.deepEqual(
      [...new Set(ids(run(project(t), dump, { subCheck: "floor" })))],
      ["check-phpstan-config:floor"],
    );
    assert.deepEqual(ids(run(project(t), dump, { subCheck: "ignore-comments" })), [
      "check-phpstan-config:ignore-comments",
    ]);
  });

  test("rejects an unknown sub-check", (t) => {
    assert.throws(() => run(project(t), fakeDump(), { subCheck: "levels" }), UsageError);
  });
});

describe("check-baselines phpstan", () => {
  test("counts the budget and fails a baseline entry without a count", (t) => {
    const root = project(t, {
      files: {
        "phpstan.neon.dist": WITH_BASELINE,
        "phpstan-baseline.neon": baseline(2, null),
        "app/Models/User.php": "<?php\n// @phpstan-ignore a.b (c)\n",
        "vendor/acme/lib/Lib.php": "<?php // @phpstan-ignore-line\n",
        "storage/framework/views/view.php": "<?php // @phpstan-ignore-line\n",
        "bootstrap/cache/services.php": "<?php // @phpstan-ignore-line\n",
      },
    });
    const result = checkBaselines({ root, subCheck: "phpstan" });
    assert.deepEqual(messages(result), [
      "phpstan-baseline.neon:9 this baseline entry has no count, so it ignores the error any number of times; regenerate the baseline with composer baseline:update",
    ]);
    assert.deepEqual(result.details.apps, [
      { app: ".", head: "4 (baseline 3, other ignoreErrors 0, inline ignores 1)", base: null },
    ]);
  });

  test("fails growth since the base, passes a shrink, and reads --head", (t) => {
    const root = project(t, {
      files: {
        "phpstan.neon.dist": WITH_BASELINE.replace(
          "reportIgnoresWithoutComments: true",
          "reportIgnoresWithoutComments: true\n    ignoreErrors:\n        - '#^Undefined property#'",
        ),
        "phpstan-baseline.neon": baseline(2, 1),
        ".gitignore": "/ide/\n",
      },
    });
    const base = commitAll(root);
    write(path.join(root, "phpstan-baseline.neon"), baseline(2, 2));
    const grown = checkBaselines({ root, base });
    assert.deepEqual(messages(grown), [
      `phpstan.neon.dist:1 the PHPStan error budget grew from 4 (baseline 3, other ignoreErrors 1, inline ignores 0) at ${base} to 5 (baseline 4, other ignoreErrors 1, inline ignores 0); fix the new errors instead of ignoring them (the baseline only shrinks)`,
    ]);
    write(path.join(root, "phpstan-baseline.neon"), baseline(2));
    write(path.join(root, "ide/helper.php"), "<?php // @phpstan-ignore-line\n");
    write(path.join(root, "docs/ignores.md"), "Never write @phpstan-ignore-line.\n");
    const shrunk = checkBaselines({ root, base });
    assert.deepEqual(shrunk.findings, [], "a gitignored file is not counted");
    assert.match(shrunk.summary, /no growth since the base: 3 \(baseline 2, other ignoreErrors 1/);
    write(path.join(root, "app/Models/User.php"), "<?php\n$a = 1; // @phpstan-ignore a.b (c)\n");
    const head = commitAll(root, "feat: head");
    assert.deepEqual(messages(checkBaselines({ root, base, head })).length, 0);
    write(path.join(root, "phpstan-baseline.neon"), baseline(5));
    assert.deepEqual(
      checkBaselines({ root, base, head }).findings,
      [],
      "--head ignores the working tree",
    );
    assert.equal(checkBaselines({ root, base: head }).findings.length, 1);
  });

  test("without --base compares the working tree with the last commit, and outside git nothing", (t) => {
    const root = project(t, {
      files: { "phpstan.neon.dist": WITH_BASELINE, "phpstan-baseline.neon": baseline(1) },
    });
    write(path.join(root, "phpstan-baseline.neon"), baseline(3));
    assert.equal(
      checkBaselines({ root }).summary,
      "check-baselines: every baseline entry is counted: 3 (baseline 3, other ignoreErrors 0, inline ignores 0)",
    );
    commitAll(root);
    write(path.join(root, "phpstan-baseline.neon"), baseline(3, 1));
    write(path.join(root, "app/Models/User.php"), "<?php\n$a = 1; // @phpstan-ignore a.b (c)\n");
    assert.deepEqual(messages(checkBaselines({ root })), [
      "phpstan.neon.dist:1 the PHPStan error budget grew from 3 (baseline 3, other ignoreErrors 0, inline ignores 0) at HEAD to 5 (baseline 4, other ignoreErrors 0, inline ignores 1); fix the new errors instead of ignoring them (the baseline only shrinks)",
    ]);
    write(path.join(root, "phpstan-baseline.neon"), baseline(2));
    write(path.join(root, "app/Models/User.php"), "<?php\n");
    const shrunk = checkBaselines({ root });
    assert.deepEqual(shrunk.findings, []);
    assert.equal(shrunk.details.base, "HEAD");
    assert.match(shrunk.summary, /: no growth since the last commit: 2 /);
  });

  test("starts the budget where the base has no configuration", (t) => {
    const root = project(t, { files: { "phpstan.neon.dist": null } });
    const base = commitAll(root);
    write(path.join(root, "phpstan.neon.dist"), WITH_BASELINE);
    write(path.join(root, "phpstan-baseline.neon"), baseline(40));
    const result = checkBaselines({ root, base });
    assert.deepEqual(result.findings, []);
    assert.deepEqual(result.details.apps[0].base, null);
  });

  test("starts the budget where the base has no manifest, and holds it from then on", (t) => {
    // A project with its own PHPStan configuration, before it adopts the Standard.
    const root = project(t, {
      manifest: null,
      files: { "phpstan.neon.dist": WITH_BASELINE, "phpstan-baseline.neon": baseline(2) },
    });
    const before = commitAll(root);
    const manifest = { version: "0.0.0", tracks: ["laravel"] };
    write(path.join(root, ".cross-stack/standard.json"), manifest);
    write(path.join(root, "phpstan-baseline.neon"), baseline(40));
    for (const result of [checkBaselines({ root, base: before }), checkBaselines({ root })]) {
      assert.deepEqual(result.findings, []);
      assert.deepEqual(result.details.apps[0].base, null);
      assert.match(
        result.summary,
        /^check-baselines: the budget starts here, since \S+ has no manifest: 40 \(baseline 40, /,
      );
    }
    const adopted = commitAll(root, "feat: adopt");
    write(path.join(root, "phpstan-baseline.neon"), baseline(41));
    assert.equal(checkBaselines({ root }).findings.length, 1);
    assert.equal(checkBaselines({ root, base: adopted }).findings.length, 1);
    // The earlier base still has no manifest; CI compares with the base branch, which now has one.
    assert.equal(checkBaselines({ root, base: before }).findings.length, 0);
  });

  test("follows includes inside the app and counts a PHP baseline", (t) => {
    const root = project(t, {
      files: {
        "phpstan.neon.dist": CONFIG.replace(
          "includes:\n",
          "includes:\n    - build/ignores.neon\n    - phpstan-baseline.php\n    - %rootDir%/conf/x.neon\n",
        ),
        "build/ignores.neon":
          "parameters:\n    ignoreErrors:\n        - '#^A$#'\n        - message: '#^B$#'\n          count: 4\n",
        "phpstan-baseline.php":
          "<?php declare(strict_types = 1);\n$ignoreErrors = [];\n$ignoreErrors[] = [\n\t'message' => '#^C$#',\n\t'count' => 6,\n];\n$ignoreErrors[] = [\n\t'message' => '#^D$#',\n];\nreturn ['parameters' => ['ignoreErrors' => $ignoreErrors]];\n",
      },
    });
    assert.deepEqual(
      checkBaselines({ root }).details.apps[0].head,
      "12 (baseline 7, other ignoreErrors 5, inline ignores 0)",
    );
  });

  test("refuses an unknown commit and --head without --base", (t) => {
    const root = project(t);
    commitAll(root);
    assert.throws(
      () => checkBaselines({ root, base: "no-such-ref" }),
      /no-such-ref is not a commit/,
    );
    assert.throws(() => checkBaselines({ root, head: "HEAD" }), /--head needs --base/);
    assert.throws(() => checkBaselines({ root, subCheck: "eslint" }), UsageError);
  });

  test("passes a project without a PHPStan configuration", (t) => {
    const result = checkBaselines({ root: project(t, { files: { "phpstan.neon.dist": null } }) });
    assert.equal(
      result.summary,
      "check-baselines: no Laravel app with a PHPStan configuration; nothing to check",
    );
  });
});

describe("check-security-suites runner-flags", () => {
  test("passes the kit's settings", (t) => {
    const result = checkSecuritySuites({ root: project(t), subCheck: "runner-flags" });
    assert.deepEqual(result.findings, []);
    assert.equal(
      result.summary,
      "check-security-suites:runner-flags: incomplete and risky tests fail the run in 1 Laravel app",
    );
  });

  test("fails a root element without both flags", (t) => {
    const root = project(t, {
      files: {
        "phpunit.xml": PHPUNIT.replace('failOnRisky="true"', 'failOnRisky="false"').replace(
          '         failOnIncomplete="true"\n',
          "",
        ),
      },
    });
    assert.deepEqual(messages(checkSecuritySuites({ root })), [
      'phpunit.xml:2 the <phpunit> element does not set failOnIncomplete="true", so such a test passes the run',
      'phpunit.xml:2 the <phpunit> element sets failOnRisky="false" instead of failOnRisky="true", so such a test passes the run',
    ]);
  });

  test("fails a test script without --fail-on-incomplete, and a missing one", (t) => {
    const without = project(t, { scripts: { test: "@php artisan test" } });
    assert.deepEqual(messages(checkSecuritySuites({ root: without })), [
      "composer.json:7 the test script does not pass --fail-on-incomplete to the test runner",
    ]);
    const none = project(t, { scripts: {} });
    assert.match(messages(checkSecuritySuites({ root: none }))[0], /has no test script/);
  });

  test("fails a --do-not-fail-on flag in any composer script or workflow", (t) => {
    const root = project(t, {
      scripts: { ...KIT_SCRIPTS, "test:quick": ["pest --do-not-fail-on-risky"] },
      files: {
        ".github/workflows/ci.yml":
          "jobs:\n  t:\n    steps:\n      # - run: pest --do-not-fail-on-risky\n      - run: vendor/bin/pest --do-not-fail-on-incomplete\n",
        ".github/workflows/notes.md": "--do-not-fail-on-risky\n",
      },
    });
    assert.deepEqual(messages(checkSecuritySuites({ root })), [
      ".github/workflows/ci.yml:5 passes --do-not-fail-on-incomplete, so such a test passes the run",
      "composer.json:13 the test:quick script passes --do-not-fail-on-risky, so such a test passes the run",
    ]);
  });

  test("reads the configuration the test script names, else the .dist files", (t) => {
    const named = project(t, {
      scripts: { test: "pest -c phpunit.ci.xml --fail-on-incomplete" },
      files: { "phpunit.ci.xml": PHPUNIT.replace('failOnRisky="true"', "") },
    });
    assert.match(
      messages(checkSecuritySuites({ root: named }))[0],
      /^phpunit\.ci\.xml:2 .*failOnRisky="true"/,
    );
    const dist = project(t, { files: { "phpunit.xml": null, "phpunit.xml.dist": PHPUNIT } });
    assert.deepEqual(checkSecuritySuites({ root: dist }).findings, []);
    const missing = project(t, { files: { "phpunit.xml": null } });
    assert.match(messages(checkSecuritySuites({ root: missing }))[0], /has no phpunit\.xml/);
  });
});

describe("the project tool's command line", () => {
  test("lists the sub-checks and refuses --head without --base", (t) => {
    const root = project(t);
    const bin = path.join(root, ".cross-stack/bin/cross-stack.mjs");
    write(bin, fs.readFileSync(BIN_TEMPLATE));
    const list = runNode(bin, ["list-checks"], { cwd: root });
    for (const id of [
      "check-phpstan-config:floor",
      "check-phpstan-config:ignore-comments",
      "check-baselines:phpstan",
      "check-security-suites:runner-flags",
    ]) {
      assert.match(list.stdout, new RegExp(`^${id} `, "m"));
    }
    const head = runNode(bin, ["check-baselines", "phpstan", "--head", "HEAD"], { cwd: root });
    assert.equal(head.status, 2);
    assert.match(head.stderr, /--head needs --base/);
    const suites = runNode(bin, ["check-security-suites", "runner-flags"], { cwd: root });
    assert.equal(suites.status, 0, suites.stderr);
  });
});

/**
 * One case for each evasion the registry lists for these rules: the evading project, and the
 * check that lets it through.
 */
const EVASIONS = [
  {
    rule: "BE-004",
    evades:
      "PHPStan run outside the composer analyse script, such as directly in a CI step or git hook, with a lower level or another configuration",
    run: (t) =>
      checkPhpstanConfig({
        root: project(t, {
          files: {
            ".github/workflows/ci.yml":
              "jobs:\n  a:\n    steps:\n      - run: vendor/bin/phpstan analyse --level 1\n",
            "lefthook.yml":
              "pre-commit:\n  jobs:\n    - run: vendor/bin/phpstan analyse -c relaxed.neon\n",
          },
        }),
        dump: fakeDump(),
        today: TODAY,
      }),
  },
  {
    rule: "BE-004",
    evades: "a wrapper script the analyse script calls, whose flags the check does not read",
    run: (t) =>
      checkPhpstanConfig({
        root: project(t, {
          scripts: { ...KIT_SCRIPTS, analyse: "bash bin/analyse.sh" },
          files: { "bin/analyse.sh": "vendor/bin/phpstan analyse --level 0\n" },
        }),
        dump: fakeDump(),
        today: TODAY,
      }),
  },
  {
    rule: "BE-005",
    evades:
      "growth committed before the check runs and pushed without a pull request, since without --base the check compares the working tree only with the last commit",
    run: (t) => {
      const root = project(t, {
        files: { "phpstan.neon.dist": WITH_BASELINE, "phpstan-baseline.neon": baseline(1) },
      });
      commitAll(root);
      write(path.join(root, "phpstan-baseline.neon"), baseline(9));
      commitAll(root, "chore: regenerate the baseline");
      return checkBaselines({ root });
    },
  },
  {
    rule: "BE-005",
    evades:
      "an existing ignoreErrors pattern broad enough to absorb a new error with the same message",
    run: (t) => {
      const broad = CONFIG.replace(
        "reportIgnoresWithoutComments: true",
        "reportIgnoresWithoutComments: true\n    ignoreErrors:\n        - '#^Access to an undefined property#'",
      );
      const root = project(t, { files: { "phpstan.neon.dist": broad } });
      const base = commitAll(root);
      write(path.join(root, "app/Models/User.php"), "<?php\n$user->missing;\n$user->other;\n");
      return checkBaselines({ root, base });
    },
  },
  {
    rule: "BE-005",
    evades:
      "an ignoreErrors entry in a file the configuration includes from outside the app's directory, or through a %parameter% path",
    run: (t) => {
      const root = project(t, {
        appDir: "api",
        manifest: { version: "0.0.0", tracks: ["laravel"], trackRoots: { laravel: "api" } },
        files: {
          "api/phpstan.neon.dist": CONFIG.replace(
            "includes:\n",
            "includes:\n    - ../shared/ignores.neon\n    - %currentWorkingDirectory%/local.neon\n",
          ),
          "shared/ignores.neon": "parameters:\n    ignoreErrors: []\n",
          "api/local.neon": "parameters:\n    ignoreErrors: []\n",
        },
      });
      const base = commitAll(root);
      const many =
        "parameters:\n    ignoreErrors:\n        - message: '#^X$#'\n          count: 30\n";
      write(path.join(root, "shared/ignores.neon"), many);
      write(path.join(root, "api/local.neon"), many);
      return checkBaselines({ root, base });
    },
  },
  {
    rule: "BE-005",
    evades:
      "the manifest removed in one commit and restored in a later one together with a larger baseline, since a base without the manifest starts the budget",
    run: (t) => {
      const root = project(t, {
        files: { "phpstan.neon.dist": WITH_BASELINE, "phpstan-baseline.neon": baseline(1) },
      });
      commitAll(root);
      fs.rmSync(path.join(root, ".cross-stack/standard.json"));
      const base = commitAll(root, "chore: remove the manifest");
      write(path.join(root, ".cross-stack/standard.json"), {
        version: "0.0.0",
        tracks: ["laravel"],
      });
      write(path.join(root, "phpstan-baseline.neon"), baseline(9));
      return checkBaselines({ root, base });
    },
  },
  {
    rule: "BE-107",
    evades:
      "pest run directly, outside the scripts and workflows the check reads, with a --do-not-fail-on-* flag or -c pointing at another phpunit configuration",
    run: (t) =>
      checkSecuritySuites({
        root: project(t, {
          files: {
            "lefthook.yml":
              "pre-push:\n  jobs:\n    - run: vendor/bin/pest --do-not-fail-on-risky\n",
            ".github/workflows/ci.yml":
              "jobs:\n  a:\n    steps:\n      - run: vendor/bin/pest -c phpunit.relaxed.xml\n",
            "phpunit.relaxed.xml": '<phpunit failOnRisky="false"/>\n',
          },
        }),
      }),
  },
  {
    rule: "BE-107",
    evades: "a test whose assertion is trivially true, which is neither incomplete nor risky",
    run: (t) =>
      checkSecuritySuites({
        root: project(t, {
          files: {
            "tests/Unit/ExampleTest.php":
              "<?php\ntest('works', fn () => expect(true)->toBeTrue());\n",
          },
        }),
      }),
  },
];

describe("each listed evasion still gets through", () => {
  for (const { rule, evades, run } of EVASIONS) {
    test(`${rule}: ${evades}`, (t) => {
      const result = run(t);
      assert.deepEqual(result.findings, [], JSON.stringify(result.findings, null, 2));
    });
  }

  test("every evasion the registry lists for these rules has a case, and BE-098 lists none", () => {
    for (const id of ["BE-004", "BE-005", "BE-098", "BE-107"]) {
      const rule = RULES.find((candidate) => candidate.id === id);
      const cases = EVASIONS.filter((entry) => entry.rule === id).map((entry) => entry.evades);
      assert.deepEqual(cases, rule.evasions, `${id}: the cases quote the registry's evasions`);
    }
    assert.equal(RULES.find((rule) => rule.id === "BE-098").enforcement, "FORCED");
  });
});
