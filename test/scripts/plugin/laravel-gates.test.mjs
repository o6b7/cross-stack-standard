/**
 * The kit's Laravel Pest gates (templates/laravel/tests/) run in a work directory of the laravel
 * fixture host, in the state adopting the kit leaves a project in. Each case adds or replaces a
 * few files, runs Pest on the one test named after the rule's gate id, as the fixture runner does,
 * and restores the files. The fixture matrix proves one violation and one allowed case per rule;
 * these cases cover the rest of what the rule registry claims for each gate: the variants it
 * catches, its allowlist, the module switch and the scope it leaves out, and that each evasion it
 * lists still gets through, so that the list stays true. A case that shows an evasion quotes it
 * in `evades`, and every evasion the registry lists needs such a case.
 *
 * The cases need PHP and the host's installed dependencies (`composer install` in
 * test/harness/laravel). Without them they skip; CROSS_STACK_REQUIRE_LARAVEL_HOST=1, set in CI's
 * fixtures job, turns the skip into a failure.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { loadHost } from "../../../scripts/lib/fixtures/host.mjs";
import { buildWorkdir } from "../../../scripts/lib/fixtures/workdir.mjs";
import { REPO_ROOT, readJson } from "./helpers.mjs";

const HARNESS_DIR = path.join(REPO_ROOT, "test", "harness");
const HOST_DIR = path.join(HARNESS_DIR, "laravel");
const REQUIRED = process.env.CROSS_STACK_REQUIRE_LARAVEL_HOST === "1";
const RULES = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules;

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

/** A PHP file of `lines`, with strict types unless `loose`. */
function php(lines, { loose = false } = {}) {
  return ["<?php", "", ...(loose ? [] : ["declare(strict_types=1);", ""]), ...lines, ""].join("\n");
}

/** A class `name` in `namespace` whose one static method returns `expression`. */
function phpClass(namespace, name, expression, options) {
  return php(
    [
      `namespace ${namespace};`,
      "",
      `final class ${name}`,
      "{",
      "    public static function run(string $value): mixed",
      "    {",
      `        return ${expression};`,
      "    }",
      "}",
    ],
    options,
  );
}

/** An allowlist that excuses `matches` until a date far ahead. */
function allowlist(rule, ...matches) {
  const entries = matches.map((match) => ({
    match,
    reason: "A case of the gate tests.",
    expires: "2999-12-31",
    owner: "maintainers",
  }));
  return `${JSON.stringify({ rule, entries }, null, 2)}\n`;
}

/** A migration that creates `table` with string `columns`. */
function migration(table, columns) {
  return php([
    "use Illuminate\\Database\\Migrations\\Migration;",
    "use Illuminate\\Database\\Schema\\Blueprint;",
    "use Illuminate\\Support\\Facades\\Schema;",
    "",
    "return new class extends Migration",
    "{",
    "    public function up(): void",
    "    {",
    `        Schema::create('${table}', function (Blueprint $table) {`,
    "            $table->id();",
    ...columns.map((column) => `            $table->string('${column}');`),
    "        });",
    "    }",
    "};",
  ]);
}

const MIGRATION = "database/migrations/2026_11_22_100000_create_products_table.php";

/** bootstrap/app.php of the host with `line` added to its exception configuration. */
function withExceptions(line) {
  const file = fs.readFileSync(path.join(HOST_DIR, "bootstrap", "app.php"), "utf8");
  const anchor = "    ->withExceptions(function (Exceptions $exceptions): void {\n";
  assert.ok(file.includes(anchor), "the host's bootstrap/app.php configures exceptions");
  return file.replace(anchor, `${anchor}        ${line}\n`);
}

/**
 * The cases of each rule: the files they write, the exit code Pest must end with (0 passes, 1 is
 * the caught violation, 2 is an error inside the test), text its output must hold and, for a case
 * that shows an evasion, the registry's words for it.
 */
const CASES = {
  "BE-001": [
    {
      name: "a namespaced class without strict types",
      files: {
        "app/Actions/Loose.php": phpClass("App\\Actions", "Loose", "$value", { loose: true }),
      },
      exit: 1,
      output: ["app/Actions/Loose.php declares a namespace but not strict_types=1"],
    },
    {
      name: "a namespaced file of functions, which Pest's toUseStrictTypes() does not see",
      files: {
        "app/helpers.php": php(
          ["namespace App;", "", "function help(): int", "{", "    return 1;", "}"],
          {
            loose: true,
          },
        ),
      },
      exit: 1,
      output: ["app/helpers.php declares a namespace but not strict_types=1"],
    },
    {
      name: "a class whose file name does not match it, which Composer cannot autoload",
      files: { "app/Misnamed.php": phpClass("App", "Other", "$value", { loose: true }) },
      exit: 1,
      output: ["app/Misnamed.php declares a namespace"],
    },
    {
      name: "strict types after a comment and in a declare block with other directives",
      files: {
        "app/Ticks.php": [
          "<?php",
          "/* Licensed under the MIT license. */",
          "declare(ticks=1, strict_types=1);",
          "",
          "namespace App;",
          "",
          "final class Ticks",
          "{",
          "}",
          "",
        ].join("\n"),
      },
      exit: 0,
    },
    {
      name: "a file without a namespace, such as a migration",
      files: {
        "database/migrations/2026_11_22_100001_loose.php": php(["return [];"], { loose: true }),
      },
      exit: 0,
    },
    {
      name: "a directory Pint does not format",
      files: { "storage/app/Loose.php": phpClass("App", "Loose", "$value", { loose: true }) },
      exit: 0,
    },
    {
      name: "an allowlisted file",
      files: {
        "app/Actions/Loose.php": phpClass("App\\Actions", "Loose", "$value", { loose: true }),
        ".cross-stack/allowlists/BE-001.json": allowlist("BE-001", "app/Actions/Loose.php"),
      },
      exit: 0,
    },
    {
      name: "an allowlist entry that excuses nothing",
      files: { ".cross-stack/allowlists/BE-001.json": allowlist("BE-001", "app/Gone.php") },
      exit: 1,
      output: [".cross-stack/allowlists/BE-001.json: the entry for app/Gone.php excuses nothing"],
    },
  ],
  "SEC-001": [
    {
      name: "md5() in an application class",
      files: { "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)") },
      exit: 1,
      output: ["Expecting 'md5' not to be used on 'App\\Support\\Token'."],
    },
    {
      name: "unserialize() in an application class",
      files: { "app/Support/Cache.php": phpClass("App\\Support", "Cache", "unserialize($value)") },
      exit: 1,
      output: ["Expecting 'unserialize' not to be used on 'App\\Support\\Cache'."],
    },
    {
      name: "rand() in a seeder",
      evades:
        "code in the Database\\Factories and Database\\Seeders namespaces, which the kit's test leaves out",
      files: {
        "database/seeders/DemoSeeder.php": phpClass(
          "Database\\Seeders",
          "DemoSeeder",
          "rand(1, 6)",
        ),
      },
      exit: 0,
    },
    {
      name: "an allowlisted class",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token"),
      },
      exit: 0,
    },
    {
      name: "evasion: an allowlisted class name covers every class whose name starts with it",
      evades: "a class whose name starts with an allowlisted class or namespace name",
      files: {
        "app/Support/TokenLegacy.php": phpClass("App\\Support", "TokenLegacy", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token"),
      },
      exit: 0,
    },
    {
      name: "an expired allowlist entry excuses nothing",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "md5($value)"),
        ".cross-stack/allowlists/SEC-001.json": allowlist("SEC-001", "App\\Support\\Token").replace(
          "2999-12-31",
          "2000-01-01",
        ),
      },
      exit: 1,
      output: ["Expecting 'md5' not to be used on 'App\\Support\\Token'."],
    },
    {
      name: "evasion: a call through call_user_func()",
      evades: "dynamic invocation through call_user_func or a variable function",
      files: {
        "app/Support/Token.php": phpClass("App\\Support", "Token", "call_user_func('md5', $value)"),
      },
      exit: 0,
    },
    {
      name: "evasion: the backtick shell operator",
      evades: "the backtick shell operator",
      files: { "app/Support/Listing.php": phpClass("App\\Support", "Listing", "`ls`") },
      exit: 0,
    },
    {
      name: "evasion: popen(), which the preset does not list",
      evades:
        "an insecure function the preset does not list, such as proc_open, popen or parse_str",
      files: { "app/Support/Pipe.php": phpClass("App\\Support", "Pipe", "popen($value, 'r')") },
      exit: 0,
    },
    {
      name: "evasion: md5 through hash()",
      evades: "md5 or sha1 called through hash() where the digest protects something",
      files: { "app/Support/Token.php": phpClass("App\\Support", "Token", "hash('md5', $value)") },
      exit: 0,
    },
    {
      name: "evasion: md5() in a class whose parent class is not installed",
      evades:
        "a class that fails to load, such as one whose parent class comes from a package that is not installed, which Pest's architecture layer skips",
      files: {
        "app/Support/Token.php": php([
          "namespace App\\Support;",
          "",
          "final class Token extends \\Acme\\Tokens\\BaseToken",
          "{",
          "    public static function run(string $value): string",
          "    {",
          "        return md5($value);",
          "    }",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: md5() in a route file",
      evades:
        "code outside the classes Composer loads from the application's namespaces, such as routes, config, migrations, files of functions and misnamed classes",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/token', fn (): string => md5('token'));",
        ]),
      },
      exit: 0,
    },
  ],
  "SEC-012": [
    {
      name: "a renderer that answers with the exception's message",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (Throwable $e) => response()->json(['message' => $e->getMessage()], 500));",
        ),
      },
      exit: 1,
      output: [
        "GET /api/cross-stack-standard/sec-012/query with Accept: application/json answered 500 with the exception message",
        "GET /cross-stack-standard/sec-012/runtime with Accept: text/html answered 500 with the exception message",
      ],
    },
    {
      name: "a renderer that answers with the exception's class",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (Throwable $e) => response()->json(['error' => class_basename($e)], 500));",
        ),
      },
      exit: 1,
      output: ["with Accept: */* answered 500 with an exception class name"],
    },
    {
      name: "a renderer that answers a server error with a success",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (RuntimeException $e) => response()->json(['ok' => true]));",
        ),
      },
      exit: 1,
      output: ["answered 200, not a server error"],
    },
    {
      name: "debug on in .env, which the test turns off",
      files: { ".env": "APP_DEBUG=true\n" },
      exit: 0,
    },
    {
      name: "evasion: a renderer that leaks only for an exception type the test does not raise",
      evades:
        "a renderer that leaks only for an exception type or a request the test does not send",
      files: {
        "bootstrap/app.php": withExceptions(
          "$exceptions->render(fn (DomainException $e) => response()->json(['message' => $e->getMessage()], 500));",
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: abort() with an exception's message, which Laravel's handler passes through",
      evades:
        "an HttpException's message, which Laravel's handler passes through, such as abort(500, $e->getMessage()) or the 404 for a missing model, which names the model class",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/orders', function (): never {",
          "    try {",
          "        throw new RuntimeException('internal detail');",
          "    } catch (RuntimeException $e) {",
          "        abort(500, $e->getMessage());",
          "    }",
          "});",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: a route that answers with a caught exception's message itself",
      evades:
        "code that catches an exception and answers with its details itself, bypassing the exception handler",
      files: {
        "routes/api.php": php([
          "use Illuminate\\Http\\JsonResponse;",
          "use Illuminate\\Support\\Facades\\Route;",
          "",
          "Route::get('/orders', function (): JsonResponse {",
          "    try {",
          "        throw new RuntimeException('internal detail');",
          "    } catch (RuntimeException $e) {",
          "        return response()->json(['message' => $e->getMessage()], 500);",
          "    }",
          "});",
        ]),
      },
      exit: 0,
    },
  ],
  "I18N-009": [
    {
      name: "a lang directory for a second locale",
      files: { "lang/ar/orders.php": php(["return [];"]) },
      exit: 1,
      output: ["lang/ar holds strings for the locale ar, and the app locale is en"],
    },
    {
      name: "a JSON lang file for a second locale",
      files: { "lang/ar.json": "{}\n" },
      exit: 1,
      output: ["lang/ar.json holds strings for the locale ar"],
    },
    {
      name: "lang files for the app locale only",
      files: { "lang/en/orders.php": php(["return [];"]), "lang/en.json": "{}\n" },
      exit: 0,
    },
    {
      name: "a middleware that sets the locale",
      files: {
        "app/Http/Middleware/SetLocale.php": phpClass(
          "App\\Http\\Middleware",
          "SetLocale",
          "app()->setLocale($value)",
        ),
      },
      exit: 1,
      output: [
        "app/Http/Middleware/SetLocale.php:11: setLocale() switches or negotiates the locale",
      ],
    },
    {
      name: "PHP's setlocale() for the character type of a shell command",
      files: {
        "app/Services/Transcoder.php": phpClass(
          "App\\Services",
          "Transcoder",
          "setlocale(LC_CTYPE, 'en_US.UTF-8')",
        ),
      },
      exit: 0,
    },
    {
      name: "a per-locale copy of a column",
      files: { [MIGRATION]: migration("products", ["name", "name_ar"]) },
      exit: 1,
      output: ["column products.name_ar holds one locale's copy of name"],
    },
    {
      name: "a translations table",
      files: { [MIGRATION]: migration("product_translations", ["locale", "name"]) },
      exit: 1,
      output: [
        "table product_translations stores translations",
        "column product_translations.locale stores a locale",
      ],
    },
    {
      name: "an allowlisted column",
      files: {
        [MIGRATION]: migration("products", ["name", "name_ar"]),
        ".cross-stack/allowlists/I18N-009.json": allowlist("I18N-009", "products.name_ar"),
      },
      exit: 0,
    },
    {
      name: "the i18n module on",
      files: {
        ".cross-stack/standard.json": `${JSON.stringify({
          version: "0.0.0",
          tracks: ["laravel"],
          locales: ["en", "ar"],
          modules: { i18n: true },
        })}\n`,
        "lang/ar/orders.php": php(["return [];"]),
        [MIGRATION]: migration("products", ["name", "name_ar"]),
      },
      exit: 0,
    },
    {
      name: "a migration that fails is an error, not a verdict",
      files: {
        [MIGRATION]: php([
          "return new class extends Illuminate\\Database\\Migrations\\Migration",
          "{",
          "    public function up(): void",
          "    {",
          "        throw new LogicException('the migration is broken');",
          "    }",
          "};",
        ]),
      },
      exit: 2,
      output: ["migrating the test database failed: the migration is broken"],
    },
    {
      name: "evasion: a suffix that is not a scanned language code",
      evades:
        "a per-locale column whose suffix is not a scanned language code, or that has neither its base column nor another locale's copy beside it",
      files: { [MIGRATION]: migration("products", ["name", "name_ms"]) },
      exit: 0,
    },
    {
      name: "evasion: a locale's copy with neither its base column nor another copy beside it",
      evades:
        "a per-locale column whose suffix is not a scanned language code, or that has neither its base column nor another locale's copy beside it",
      files: { [MIGRATION]: migration("products", ["title", "name_ar"]) },
      exit: 0,
    },
    {
      name: "evasion: a branch on Accept-Language without a locale call",
      evades:
        "locale handling the scan does not recognise, such as a branch on Accept-Language without a locale call",
      files: {
        "app/Support/Greeting.php": phpClass(
          "App\\Support",
          "Greeting",
          "str_starts_with($value, 'ar') ? 'Marhaba' : 'Hello'",
        ),
      },
      exit: 0,
    },
    {
      name: "evasion: a model that localizes through a package's parent class",
      evades:
        "a localizing trait or contract that the app reaches only through a parent class or a package",
      files: {
        "app/Models/Product.php": php([
          "namespace App\\Models;",
          "",
          "use Acme\\Localization\\LocalizedModel;",
          "",
          "final class Product extends LocalizedModel",
          "{",
          "}",
        ]),
      },
      exit: 0,
    },
    {
      name: "evasion: a locale switch outside app/, routes/ and bootstrap/",
      evades: "code outside app/, routes/ and bootstrap/, or under a linked directory",
      files: {
        "src/Http/SetLocale.php": phpClass("Acme\\Http", "SetLocale", "app()->setLocale($value)"),
      },
      exit: 0,
    },
    {
      name: "evasion: a column of translations that the scan does not name",
      evades:
        "translations stored in a column or a table the scan does not name, such as a JSON column of translations",
      files: { [MIGRATION]: migration("products", ["name", "translations"]) },
      exit: 0,
    },
    {
      name: "evasion: a translations table on a second database connection",
      evades: "tables of a database connection other than the default one",
      files: {
        [MIGRATION]: php([
          "use Illuminate\\Database\\Migrations\\Migration;",
          "use Illuminate\\Database\\Schema\\Blueprint;",
          "use Illuminate\\Support\\Facades\\Schema;",
          "",
          "return new class extends Migration",
          "{",
          "    public function up(): void",
          "    {",
          "        config(['database.connections.content' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);",
          "        Schema::connection('content')->create('product_translations', function (Blueprint $table) {",
          "            $table->id();",
          "            $table->string('locale');",
          "        });",
          "    }",
          "};",
        ]),
      },
      exit: 0,
    },
  ],
};

describe("the gate cases", () => {
  for (const [ruleId, cases] of Object.entries(CASES)) {
    test(`${ruleId}: each evasion the registry lists has a case, and each such case passes`, () => {
      const evasions = RULES.find((candidate) => candidate.id === ruleId)?.evasions ?? [];
      const shown = cases.filter((entry) => entry.evades !== undefined);
      for (const evasion of evasions) {
        assert.ok(
          shown.some((entry) => entry.evades === evasion),
          `no case shows the evasion: ${evasion}`,
        );
      }
      for (const { name, evades, exit } of shown) {
        assert.ok(evasions.includes(evades), `${name}: the registry does not list ${evades}`);
        assert.equal(exit, 0, `${name}: an evasion gets through, so the gate passes`);
      }
    });
  }
});

describe("the kit's Laravel gates", { skip: SKIP }, () => {
  let dir = null;
  let workdir = null;

  before(async () => {
    assert.equal(MISSING, null, MISSING ?? "");
    dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-laravel-gates-")));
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
    describe(ruleId, () => {
      const rule = RULES.find((candidate) => candidate.id === ruleId);

      test("its gate is a Pest test of the kit", () => {
        assert.equal(rule?.gate?.kind, "pest");
      });

      for (const { name, files, exit, output = [] } of cases) {
        test(name, () => {
          const restore = apply(files);
          try {
            const run = spawnSync(
              "php",
              [
                "vendor/bin/pest",
                "--compact",
                "--colors=never",
                "--filter",
                rule.gate.id.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"),
              ],
              {
                cwd: workdir,
                encoding: "utf8",
                env: { ...process.env, PAO_DISABLE: "1", NO_COLOR: "1", CI: "1", COLUMNS: "200" },
                timeout: 120_000,
              },
            );
            const text = `${run.stdout}${run.stderr}`;
            assert.equal(run.status, exit, text);
            // A filter that matches no test also exits 0, so a pass must have run the gate. Pest
            // counts a passing test as deprecated when the code it loads is, as a backtick is from
            // PHP 8.5.
            if (exit === 0) {
              assert.match(text, /Tests:\s+1 (?:passed|deprecated)\b/, `the gate ran:\n${text}`);
            }
            if (exit === 1)
              assert.ok(text.includes(rule.gate.id), `the output names the gate:\n${text}`);
            for (const needle of output)
              assert.ok(text.includes(needle), `the output has ${needle}:\n${text}`);
          } finally {
            restore();
          }
        });
      }
    });
  }
});
