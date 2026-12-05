/**
 * The Laravel gate package, packages/laravel: its Composer metadata and the files the kit's copy
 * carries; and, where PHP and the package's development dependencies are installed, its own Pest
 * tests, PHPStan and Pint, and a comparison with the project tool. The package's classes read the
 * manifest and the allowlists for the Pest gates while the project tool checks the same files, so
 * the two must agree on which modules are on, which directory holds the allowlists, which entries
 * are still valid, which directories are laravel track roots and which rule settings are valid.
 * laravel-probe.php answers for the package.
 *
 * Without PHP or `composer install` in packages/laravel, the PHP tests skip;
 * CROSS_STACK_REQUIRE_LARAVEL_PACKAGE=1, set in CI's fixtures job, turns the skip into a failure.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  checkAllowlists,
  checkStandardConfig,
  validateAgainstSchema,
} from "../../plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
import { VENDORED_PACKAGES } from "../../scripts/build-plugin-data.mjs";

const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const PACKAGE_DIR = path.join(REPO_ROOT, "packages", "laravel");
const PROBE = fileURLToPath(new URL("laravel-probe.php", import.meta.url));
const VERSION = fs.readFileSync(path.join(REPO_ROOT, "VERSION"), "utf8").trim();
const STANDARD_SCHEMA = readJson(
  path.join(REPO_ROOT, "plugins/cross-stack-standard/data/standard.schema.json"),
);
const REQUIRED = process.env.CROSS_STACK_REQUIRE_LARAVEL_PACKAGE === "1";
/** The date every comparison runs on, so that expiry does not depend on the clock. */
const TODAY = "2026-11-22";

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function php(args, options = {}) {
  return spawnSync("php", args, { encoding: "utf8", ...options });
}

/** Why the PHP tests cannot run here, or null when they can. */
function unavailable() {
  const version = php(["--version"]);
  if (version.error || version.status !== 0) return "php is not on PATH";
  if (!fs.existsSync(path.join(PACKAGE_DIR, "vendor", "autoload.php"))) {
    return "packages/laravel has no vendor/: run composer install in packages/laravel";
  }
  return null;
}

const MISSING = unavailable();
const SKIP = MISSING !== null && !REQUIRED ? MISSING : false;

/** The package's top-level names that git tracks or would track. */
function topLevelNames() {
  const listed = spawnSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "packages/laravel"],
    { cwd: REPO_ROOT, encoding: "utf8" },
  );
  assert.equal(listed.status, 0, listed.stderr);
  const names = listed.stdout
    .split("\0")
    .filter(Boolean)
    .map((file) => file.slice("packages/laravel/".length).split("/")[0]);
  return [...new Set(names)].sort();
}

/** The names that packages/laravel/.gitattributes marks export-ignore. */
function exportIgnored() {
  const names = new Set();
  const text = fs.readFileSync(path.join(PACKAGE_DIR, ".gitattributes"), "utf8");
  for (const line of text.split("\n")) {
    if (line.trim() === "" || line.startsWith("#")) continue;
    const match = /^\/([^/\s*?[\]]+) export-ignore$/.exec(line);
    assert.ok(match, `.gitattributes: "${line}" is not "/<top-level name> export-ignore"`);
    names.add(match[1]);
  }
  return names;
}

describe("the Laravel gate package's metadata", () => {
  const composer = readJson(path.join(PACKAGE_DIR, "composer.json"));
  const vendored = VENDORED_PACKAGES.find((entry) => entry.source === "packages/laravel");

  test("carries no version, which the kit's path repository supplies (0017, 0024)", () => {
    assert.equal(Object.hasOwn(composer, "version"), false);
  });

  // Adopters install the package into their app, so it needs nothing at runtime but PHP and the
  // parser that every app with Pest already installs through PHPUnit's code coverage (0113).
  test("needs nothing at runtime but PHP and the parser that Pest already installs", () => {
    assert.deepEqual(composer.require, { php: "^8.3", "nikic/php-parser": "^5.0" });
  });

  test("autoloads src/ and names a PHPStan extension that exists", () => {
    assert.deepEqual(composer.autoload, { "psr-4": { "CrossStackStandard\\Laravel\\": "src/" } });
    assert.deepEqual(composer.extra.phpstan.includes, ["extension.neon"]);
    assert.ok(fs.statSync(path.join(PACKAGE_DIR, "extension.neon")).isFile());
  });

  test("is licensed as the repository is", () => {
    assert.equal(
      fs.readFileSync(path.join(PACKAGE_DIR, "LICENSE"), "utf8"),
      fs.readFileSync(path.join(REPO_ROOT, "LICENSE"), "utf8"),
    );
  });

  test("is vendored into the laravel kit with its licence and all that Composer loads", () => {
    assert.ok(vendored, "scripts/build-plugin-data.mjs does not vendor packages/laravel");
    assert.deepEqual(vendored.targets, ["laravel/vendor/laravel"]);
    const needed = [
      "LICENSE",
      "composer.json",
      ...Object.values(composer.autoload["psr-4"]).map((dir) => dir.replace(/\/$/, "")),
      ...composer.extra.phpstan.includes,
    ];
    for (const name of needed)
      assert.ok(vendored.include.includes(name), `${name} is not vendored`);
  });

  test("leaves out of its dist archive exactly what the kit's copy leaves out", () => {
    const ignored = exportIgnored();
    for (const name of topLevelNames()) {
      const kept = vendored.include.includes(name);
      assert.notEqual(
        kept,
        ignored.has(name),
        `${name} is ${kept ? "vendored and export-ignored" : "neither vendored nor export-ignored"}`,
      );
    }
    for (const name of ignored) {
      assert.ok(fs.existsSync(path.join(PACKAGE_DIR, name)), `.gitattributes names ${name}`);
    }
  });

  // The rules' tests (tests/PHPStan/) expect the exact errors of their data files, so a class that
  // shows an evasion passes only while the rule lets it through. Each evasion the registry lists
  // for a rule the package's PHPStan rules gate needs such a class, marked with its words.
  test("shows each evasion of its PHPStan rules in their test data", () => {
    const dataDir = path.join(PACKAGE_DIR, "tests", "PHPStan", "data");
    const shown = new Set(
      fs
        .readdirSync(dataDir)
        .filter((name) => name.endsWith(".php"))
        .flatMap((name) => [
          ...fs.readFileSync(path.join(dataDir, name), "utf8").matchAll(/^\/\/ evades: (.+)$/gm),
        ])
        .map((match) => match[1]),
    );
    const rules = readJson(path.join(REPO_ROOT, "registry", "rules.json")).rules.filter(
      (rule) =>
        rule.track === "laravel" && rule.gate?.kind === "phpstan" && rule.enforcement !== "REVIEW",
    );
    assert.ok(rules.length > 0, "no promoted rule is gated by the package's PHPStan rules");
    for (const rule of rules) {
      for (const evasion of rule.evasions) {
        assert.ok(shown.has(evasion), `${rule.id}: no test data shows the evasion: ${evasion}`);
      }
    }
  });
});

describe(
  "the Laravel gate package with PHP and its development dependencies",
  { skip: SKIP },
  () => {
    let dir = null;

    before(() => {
      assert.equal(MISSING, null, MISSING ?? "");
      dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "csf-laravel-package-")));
    });

    after(() => {
      if (dir) fs.rmSync(dir, { recursive: true, force: true });
    });

    for (const [tool, args] of [
      ["pest", ["--compact"]],
      // The limit is the one the kit's own `analyse` script sets: a worker that analyses the
      // package without a result cache needs more than PHP's default of 128M.
      ["phpstan", ["analyse", "--no-progress", "--no-ansi", "--memory-limit=1G"]],
      ["pint", ["--test"]],
    ]) {
      test(`passes ${tool}`, () => {
        const run = php([path.join("vendor", "bin", tool), ...args], { cwd: PACKAGE_DIR });
        assert.equal(run.status, 0, `${tool} exited ${run.status}:\n${run.stdout}${run.stderr}`);
      });
    }

    let projects = 0;
    /** A scratch project with the given files; JSON values are written as JSON. */
    function project(files) {
      const root = path.join(dir, `project-${(projects += 1)}`);
      for (const [relative, content] of Object.entries(files)) {
        const file = path.join(root, ...relative.split("/"));
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content));
      }
      fs.mkdirSync(root, { recursive: true });
      return root;
    }

    const manifest = (fields = {}) => ({ version: VERSION, tracks: ["laravel"], ...fields });

    const allowlist = (rule, entries) => ({
      rule,
      entries: entries.map(([match, expires]) => ({
        match,
        reason: "Converted in a later change.",
        expires,
        owner: "@o6b7",
      })),
    });

    /** The package's answers to the requests, in order. */
    function probe(requests) {
      const run = php([PROBE], { input: JSON.stringify(requests) });
      assert.equal(run.status, 0, `the probe exited ${run.status}:\n${run.stdout}${run.stderr}`);
      return JSON.parse(run.stdout);
    }

    test("turns on the modules the schema's enabledModule matches, and no others", () => {
      const settings = {
        tenancy: true,
        i18n: false,
        "api-contract": {},
        "bff-auth": { enabled: true },
        design: { enabled: false },
      };
      const root = project({ ".cross-stack/standard.json": manifest({ modules: settings }) });
      const modules = Object.keys(STANDARD_SCHEMA.properties.modules.properties);
      const [answer] = probe([{ root, modules, rule: "BE-001", today: TODAY }]);
      for (const module of modules) {
        const expected =
          Object.hasOwn(settings, module) &&
          validateAgainstSchema(STANDARD_SCHEMA.$defs.enabledModule, settings[module]).length === 0;
        assert.equal(answer.modules[module], expected, module);
      }
    });

    test("reads the allowlists from the directory check-allowlists reads", () => {
      const candidates = [
        "config/allowlists",
        "config/allowlists//",
        "./lists",
        "a..b/lists",
        "/etc/allowlists",
        "C:/allowlists",
        "config/../allowlists",
        "..",
        "config/*",
        "config\\allowlists",
        "",
        7,
      ];
      const expired = allowlist("BE-001", [["app/Old.php", "2026-11-01"]]);
      const roots = candidates.map((allowlistsDir) => {
        const files = {
          ".cross-stack/standard.json": manifest({ allowlistsDir }),
          ".cross-stack/allowlists/BE-001.json": expired,
        };
        // A directory the schema accepts gets a file too, so either reading leaves a finding.
        const accepted =
          validateAgainstSchema(STANDARD_SCHEMA.properties.allowlistsDir, allowlistsDir).length ===
          0;
        if (accepted) files[`${allowlistsDir.replace(/\/+$/, "")}/BE-001.json`] = expired;
        return project(files);
      });
      const answers = probe(roots.map((root) => ({ root, rule: "BE-001", today: TODAY })));
      roots.forEach((root, index) => {
        const [finding] = checkAllowlists({ root, today: TODAY }).findings;
        assert.ok(
          finding,
          `check-allowlists read no file for ${JSON.stringify(candidates[index])}`,
        );
        assert.equal(
          answers[index].allowlistsDir,
          path.posix.dirname(finding.path),
          JSON.stringify(candidates[index]),
        );
      });
    });

    test("keeps exactly the entries check-allowlists does not report expired", () => {
      const entries = [
        ["app/Yesterday.php", "2026-11-21"],
        ["app/Today.php", TODAY],
        ["app/Tomorrow.php", "2026-11-23"],
        ["app/Summer.php", "2027-06-30"],
      ];
      const root = project({
        ".cross-stack/standard.json": manifest(),
        ".cross-stack/allowlists/BE-001.json": allowlist("BE-001", entries),
      });
      const [answer] = probe([{ root, rule: "BE-001", today: TODAY }]);
      const reported = checkAllowlists({ root, today: TODAY }).findings.map((f) => f.message);
      const expired = entries
        .map(([match]) => match)
        .filter((match) => reported.some((m) => m.includes(`${JSON.stringify(match)} expired on`)));
      assert.deepEqual(expired, ["app/Yesterday.php"]);
      assert.deepEqual(answer.matches, ["app/Today.php", "app/Tomorrow.php", "app/Summer.php"]);
    });

    test("finds the project of an app in the directories check-standard-config covers", () => {
      const cases = [
        { trackRoots: { laravel: "api" }, covered: true },
        { trackRoots: { laravel: "./api/" }, covered: true },
        { trackRoots: { laravel: ["admin", "api"] }, covered: true },
        { trackRoots: { laravel: "admin" }, covered: false },
        { trackRoots: { web: "api" }, covered: false },
        { covered: false },
      ];
      const roots = cases.map(({ trackRoots }) =>
        project({
          ".cross-stack/standard.json": manifest(trackRoots ? { trackRoots } : {}),
          "api/composer.json": { require: { "laravel/framework": "^13.0" } },
        }),
      );
      const answers = probe(roots.map((root) => ({ find: path.join(root, "api") })));
      cases.forEach(({ trackRoots, covered }, index) => {
        const what = JSON.stringify(trackRoots ?? null);
        const findings = checkStandardConfig({ root: roots[index] }).findings;
        const uncovered = findings.some((f) =>
          f.message.includes("trackRoots.laravel does not name"),
        );
        assert.equal(!uncovered, covered, `check-standard-config, for ${what}`);
        if (covered) assert.deepEqual(answers[index], { root: roots[index] }, what);
        else assert.match(answers[index].error ?? "", /trackRoots\.laravel/, what);
      });
    });

    /** The package's answers for projects whose manifests set `rules` to each candidate. */
    function routeSettings(candidates) {
      const roots = candidates.map((rules) =>
        project({ ".cross-stack/standard.json": manifest(rules === undefined ? {} : { rules }) }),
      );
      const answers = probe(roots.map((root) => ({ root, authentication: true, today: TODAY })));
      return roots.map((root, index) => ({
        what: JSON.stringify(candidates[index]) ?? "no rules",
        refused: "error" in answers[index],
        reported: checkStandardConfig({ root })
          .findings.map((f) => f.message)
          .filter((message) => message.startsWith("/rules")),
      }));
    }

    test("refuses exactly the rules.SEC-005 settings check-standard-config reports", () => {
      const candidates = [
        undefined,
        {},
        { "SEC-005": {} },
        { "SEC-005": { publicRoutes: [], authMiddleware: [] } },
        {
          "SEC-005": {
            publicRoutes: [
              "POST api/v1/login",
              "GET api/status",
              "OPTIONS api/{any}",
              "QUERY api/search",
            ],
          },
        },
        { "SEC-005": { authMiddleware: ["App\\Http\\Middleware\\ApiKey", "\\App\\Auth", "_A1"] } },
        [],
        null,
        "SEC-005",
        { "SEC-005": null },
        { "SEC-005": [] },
        { "SEC-005": { publicRoutes: "POST api/login" } },
        { "SEC-005": { publicRoutes: { login: "POST api/login" } } },
        { "SEC-005": { publicRoutes: [7] } },
        { "SEC-005": { publicRoutes: ["post api/login"] } },
        { "SEC-005": { publicRoutes: ["CONNECT api/login"] } },
        { "SEC-005": { publicRoutes: ["TRACE api/login"] } },
        { "SEC-005": { publicRoutes: ["POST"] } },
        { "SEC-005": { publicRoutes: ["POST  api/login"] } },
        { "SEC-005": { publicRoutes: ["POST api/login\n"] } },
        { "SEC-005": { publicRoutes: ["POST api/login", "POST api/login"] } },
        { "SEC-005": { authMiddleware: ["auth:sanctum"] } },
        { "SEC-005": { authMiddleware: [""] } },
        { "SEC-005": { authMiddleware: ["1App"] } },
        { "SEC-005": { authMiddleware: ["App\\\\Http"] } },
        { "SEC-005": { authMiddleware: ["App\\Http\\"] } },
        { "SEC-005": { authMiddleware: ["App\\Auth\n"] } },
      ];
      const results = routeSettings(candidates);
      for (const { what, refused, reported } of results) {
        assert.equal(refused, reported.length > 0, `${what}: ${reported.join("; ")}`);
      }
      const refusals = results.filter(({ refused }) => refused).length;
      assert.ok(refusals > 0 && refusals < candidates.length, "the candidates hold both kinds");
    });

    test("leaves the settings it does not read to check-standard-config", () => {
      const candidates = [
        { "SEC-006": {} },
        { "SEC-005": { publicRoutes: ["POST api/v1/login"], allowed: [] } },
      ];
      for (const { what, refused, reported } of routeSettings(candidates)) {
        assert.equal(refused, false, what);
        assert.match(reported.join("\n"), /unknown property/, what);
      }
    });
  },
);
