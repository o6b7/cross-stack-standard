/**
 * Tests for `check-next-floor` of the kit's project tool
 * (templates/shared/cross-stack/bin/cross-stack.mjs): the SEC-045 check that every package
 * installing Next.js declares a range and resolves a lockfile version at or above the lowest
 * patched release of its major line.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  bunLockNextVersions,
  checkNextFloor,
  nextFloorProblem,
  nextRangeProblem,
  npmLockNextVersions,
  pnpmLockNextVersions,
  yarnLockNextVersions,
} from "../../../plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
import { BIN_TEMPLATE, REPO_ROOT, readJson, runNode, tempDir, write } from "./helpers.mjs";

/** Floors for the unit tests, independent of the shipped data. */
const FLOORS = { 15: "15.5.29", 16: "16.4.5" };

/** Creates a scratch project with the tool at .cross-stack/bin/cross-stack.mjs. */
function project(t, files = {}) {
  const root = tempDir(t, "cross-stack-next-floor-");
  const bin = path.join(root, ".cross-stack/bin/cross-stack.mjs");
  write(bin, fs.readFileSync(BIN_TEMPLATE));
  for (const [relative, content] of Object.entries(files))
    write(path.join(root, relative), content);
  return { root, run: (...args) => runNode(bin, args, { cwd: root }) };
}

/** 1-based line of the first line of `text` that contains `needle`. */
function lineWith(text, needle) {
  const index = text.split("\n").findIndex((line) => line.includes(needle));
  assert.notEqual(index, -1, `no line contains ${needle}`);
  return index + 1;
}

const webPackage = (next = "16.4.6", extra = {}) => ({
  name: "web",
  private: true,
  dependencies: { next, react: "19.3.0", "react-dom": "19.3.0" },
  ...extra,
});

const nextEntry = (version) => ({
  version,
  resolved: `https://registry.npmjs.org/next/-/next-${version}.tgz`,
  license: "MIT",
});

/** An npm lockfile (lockfileVersion 3) for one package that installs `next`. */
const npmLock = (version, extra = {}) => ({
  name: "web",
  lockfileVersion: 3,
  requires: true,
  packages: {
    "": { name: "web", dependencies: { next: version } },
    "node_modules/next": nextEntry(version),
    ...extra,
  },
});

const check = (root) => checkNextFloor({ root, floors: FLOORS });
const lines = (result) =>
  result.findings.map((finding) => `${finding.path}:${finding.line} ${finding.message}`);

describe("nextFloorProblem", () => {
  test("a release at or above the floor of its major line passes", () => {
    for (const version of ["16.4.5", "16.4.6", "16.10.0", "15.5.29", "15.6.0"]) {
      assert.equal(nextFloorProblem(version, FLOORS), null, version);
    }
  });

  test("a release below the floor of its line fails and names the floor", () => {
    assert.equal(
      nextFloorProblem("16.4.4", FLOORS),
      "next 16.4.4 is below the security floor 16.4.5 for Next.js 16.x; upgrade next to 16.4.5 or later",
    );
    assert.match(nextFloorProblem("15.5.28", FLOORS), /below the security floor 15\.5\.29 for/);
  });

  test("a line older than every floor is not supported; a newer line passes", () => {
    assert.equal(
      nextFloorProblem("14.2.35", FLOORS),
      "next 14.2.35 is on Next.js 14.x, which the Standard does not support; upgrade next to 16.4.5 or later",
    );
    assert.equal(nextFloorProblem("17.0.0", FLOORS), null);
    // The shipped data names 16.x only (ADR 0072), so a patched 15.x release fails as well.
    assert.match(
      nextFloorProblem("15.5.29", { 16: "16.4.5" }),
      /^next 15\.5\.29 is on Next\.js 15\.x, which the Standard does not support;/,
    );
  });

  test("a prerelease or a source that is not a version fails", () => {
    assert.equal(
      nextFloorProblem("16.5.0-canary.3", FLOORS),
      "next 16.5.0-canary.3 is a prerelease, which the security floor does not cover; pin a release at or above 16.4.5",
    );
    assert.match(
      nextFloorProblem("git+https://github.com/vercel/next.js.git#0123abc", FLOORS),
      /is not a release version, so the security floor cannot be checked; pin a release at or above 16\.4\.5$/,
    );
  });

  test("no floors, no problem", () => {
    assert.equal(nextFloorProblem("9.0.0", {}), null);
  });
});

describe("nextRangeProblem", () => {
  test("a range whose every release meets the floor passes", () => {
    for (const spec of [
      "16.4.6",
      "=16.4.5",
      "v16.4.6",
      "^16.4.5",
      "~16.4.5",
      ">=16.4.5",
      ">16.4.4",
      ">= 16.4.5 < 17",
      "16.4.5 - 16.5",
      "^15.5.29 || ^16.4.5",
      "~15.5.29",
      "17.x",
      "npm:next@^16.4.5",
    ]) {
      assert.equal(nextRangeProblem(spec, FLOORS), null, spec);
    }
  });

  test("a range that allows a release below the floor fails with its lowest one", () => {
    assert.equal(
      nextRangeProblem("^16.0.0", FLOORS),
      'declares next "^16.0.0", which allows 16.0.0, below the security floor 16.4.5 for Next.js 16.x; raise its lowest version to 16.4.5 or later',
    );
    const cases = {
      "16.4.x": "allows 16.4.0, below the security floor 16.4.5",
      ">=15.5.29": "allows 16.0.0, below the security floor 16.4.5",
      "^15.5.29 || ^16.0.0": "allows 16.0.0, below",
      "~15.5.0": "allows 15.5.0, below the security floor 15.5.29",
      "npm:next@^16.0.0": "allows 16.0.0, below",
      ">16.4.3": "allows 16.4.4, below",
      "<17": "allows 0.0.0, on Next.js 0.x",
      "*": "allows 0.0.0, on Next.js 0.x",
      "": "allows 0.0.0, on Next.js 0.x",
      "^14.2.0":
        "allows 14.2.0, on Next.js 14.x, which the Standard does not support; raise its lowest version to 16.4.5 or later",
    };
    for (const [spec, expected] of Object.entries(cases)) {
      assert.ok(
        nextRangeProblem(spec, FLOORS)?.includes(expected),
        `${spec}: ${nextRangeProblem(spec, FLOORS)}`,
      );
    }
  });

  test("an exact pin below the floor is named once", () => {
    assert.equal(
      nextRangeProblem("16.2.9", FLOORS),
      "declares next 16.2.9, below the security floor 16.4.5 for Next.js 16.x; raise it to 16.4.5 or later",
    );
    assert.equal(
      nextRangeProblem("14.0.4", FLOORS),
      "declares next 14.0.4, on Next.js 14.x, which the Standard does not support; raise it to 16.4.5 or later",
    );
  });

  test("a range that allows prereleases fails", () => {
    assert.equal(
      nextRangeProblem("^16.5.0-canary.3", FLOORS),
      'declares next "^16.5.0-canary.3", which allows prereleases, which the security floor does not cover; declare a release at or above 16.4.5',
    );
  });

  test("dist-tags, aliases, protocols and URLs are left to the lockfile", () => {
    for (const spec of [
      "latest",
      "canary",
      "npm:@acme/next-fork@1.0.0",
      "workspace:*",
      "catalog:",
      "file:../next",
      "github:vercel/next.js#v16.4.6",
      "vercel/next.js",
      "https://example.com/next-16.4.6.tgz",
    ]) {
      assert.equal(nextRangeProblem(spec, FLOORS), null, spec);
    }
  });

  test("text that is no range, tag or source fails", () => {
    assert.equal(
      nextRangeProblem(">=16.4.5 <<17", FLOORS),
      'declares next ">=16.4.5 <<17", which is not a version range this check can read; declare a release at or above 16.4.5, or a range that starts there',
    );
  });
});

describe("lockfile readers", () => {
  test("npm lockfileVersion 3: every node_modules/next, aliases, links and other sources", () => {
    const lock = npmLock("16.4.6", {
      "apps/docs/node_modules/next": nextEntry("15.5.29"),
      "node_modules/@next/env": { version: "16.4.6" },
      "node_modules/next-auth": { version: "4.24.13" },
      "packages/ui/node_modules/next": {
        name: "@acme/next-fork",
        version: "1.0.0",
        resolved: "https://registry.npmjs.org/@acme/next-fork/-/next-fork-1.0.0.tgz",
      },
      "packages/kit/node_modules/next": { resolved: "../next", link: true },
      "packages/git/node_modules/next": {
        version: "16.4.6",
        resolved: "git+ssh://git@github.com/vercel/next.js.git#0123abc",
      },
    });
    const text = `${JSON.stringify(lock, null, 2)}\n`;
    assert.deepEqual(npmLockNextVersions(text), {
      versions: [
        { version: "16.4.6", line: lineWith(text, '"node_modules/next"') },
        { version: "15.5.29", line: lineWith(text, '"apps/docs/node_modules/next"') },
        {
          version: "1.0.0",
          line: lineWith(text, '"packages/ui/node_modules/next"'),
          alias: "@acme/next-fork",
        },
        { version: "", line: lineWith(text, '"packages/kit/node_modules/next"'), from: "../next" },
        {
          version: "16.4.6",
          line: lineWith(text, '"packages/git/node_modules/next"'),
          from: "git+ssh://git@github.com/vercel/next.js.git#0123abc",
        },
      ],
    });
  });

  test("npm lockfileVersion 1: nested dependencies, in text order", () => {
    const lock = {
      name: "legacy",
      lockfileVersion: 1,
      requires: true,
      dependencies: {
        next: { version: "9.5.0", requires: { react: "^16.6.0" } },
        "storybook-next": {
          version: "1.0.0",
          dependencies: {
            next: { version: "npm:@acme/next-fork@1.0.0" },
            other: { version: "1.0.0", dependencies: { next: { version: "npm:next@15.5.29" } } },
          },
        },
      },
    };
    const text = `${String.fromCharCode(0xfeff)}${JSON.stringify(lock, null, 2)}\n`;
    const found = npmLockNextVersions(text).versions;
    assert.deepEqual(
      found.map(({ version, alias }) => [version, alias]),
      [
        ["9.5.0", undefined],
        ["1.0.0", "@acme/next-fork"],
        ["15.5.29", undefined],
      ],
    );
    assert.deepEqual(
      found.map(({ line }) => line),
      text
        .split("\n")
        .map((line, index) => (/^\s*"next": \{/.test(line) ? index + 1 : null))
        .filter(Boolean),
    );
  });

  test("npm: invalid JSON is an error at its line", () => {
    const result = npmLockNextVersions('{\n  "lockfileVersion": 3,\n  "packages": {,\n  }\n}\n');
    assert.equal(result.line, 3);
    assert.match(result.error, /^invalid JSON: /);
  });

  test("pnpm lockfile versions 9, 6 and 5", () => {
    const v9 = [
      "lockfileVersion: '9.0'",
      "",
      "importers:",
      "",
      "  .:",
      "    dependencies:",
      "      next:",
      "        specifier: 16.2.9",
      "        version: 16.2.9(react-dom@19.3.0(react@19.3.0))(react@19.3.0)",
      "",
      "packages:",
      "",
      "  '@next/env@16.2.9':",
      "    resolution: {integrity: sha512-AAAA}",
      "",
      "  next-auth@4.24.13:",
      "    peerDependencies:",
      "      next: ^12.2.5 || ^13 || ^14 || ^15 || ^16",
      "",
      "  next@16.2.9:",
      "    resolution: {integrity: sha512-BBBB}",
      "",
      "  next@https://codeload.github.com/vercel/next.js/tar.gz/0123abc:",
      "    resolution: {tarball: https://codeload.github.com/vercel/next.js/tar.gz/0123abc}",
      "",
      "snapshots:",
      "",
      "  next-auth@4.24.13(next@16.2.9(react@19.3.0)):",
      "    dependencies:",
      "      next: 16.2.9(react@19.3.0)",
      "",
      "  next@16.2.9(react-dom@19.3.0(react@19.3.0))(react@19.3.0):",
      "    dependencies:",
      "      '@next/env': 16.2.9",
      "",
    ].join("\n");
    assert.deepEqual(pnpmLockNextVersions(v9).versions, [
      { version: "16.2.9", line: 20 },
      { version: "https://codeload.github.com/vercel/next.js/tar.gz/0123abc", line: 23 },
      { version: "16.2.9", line: 32 },
    ]);
    const v6 = "lockfileVersion: '6.0'\n\npackages:\n\n  /next@16.5.0-canary.3(react@19.3.0):\n";
    assert.deepEqual(pnpmLockNextVersions(v6).versions, [{ version: "16.5.0-canary.3", line: 5 }]);
    const v5 =
      "lockfileVersion: 5.4\n\npackages:\n\n  /next/13.4.0_react-dom@18.2.0+react@18.2.0:\n";
    assert.deepEqual(pnpmLockNextVersions(v5).versions, [{ version: "13.4.0", line: 5 }]);
    const oneLine = "lockfileVersion: '9.0'\n\nsnapshots:\n\n  next@16.4.6: {}\n";
    assert.deepEqual(pnpmLockNextVersions(oneLine).versions, [{ version: "16.4.6", line: 5 }]);
  });

  test("Yarn 1: multi-descriptor headers, aliases and Git sources", () => {
    const text = [
      "# THIS IS AN AUTOGENERATED FILE. DO NOT EDIT THIS FILE DIRECTLY.",
      "# yarn lockfile v1",
      "",
      "",
      '"@next/env@16.2.9":',
      '  version "16.2.9"',
      "",
      "next-auth@^4.24.13:",
      '  version "4.24.13"',
      "  dependencies:",
      '    next "^16"',
      "",
      '"next@^12.0.0 || ^13.0.0 || ^14.0.0 || ^15.0.0 || ^16.0.0", next@16.2.9:',
      '  version "16.2.9"',
      '  resolved "https://registry.yarnpkg.com/next/-/next-16.2.9.tgz#cccc"',
      "",
      '"next@npm:@acme/next-fork@1.0.0":',
      '  version "1.0.0"',
      "",
      "next@vercel/next.js#0123abc:",
      '  version "16.4.6"',
      "",
    ].join("\n");
    assert.deepEqual(yarnLockNextVersions(text).versions, [
      { version: "16.2.9", line: 14 },
      { version: "1.0.0", line: 18, alias: "@acme/next-fork" },
      { version: "16.4.6", line: 21, from: "vercel/next.js#0123abc" },
    ]);
  });

  test("Yarn Berry: npm and patch descriptors are next; other protocols are sources", () => {
    const text = [
      "__metadata:",
      "  version: 8",
      "  cacheKey: 10c0",
      "",
      '"next@npm:16.4.6, next@npm:latest":',
      "  version: 16.4.6",
      '  resolution: "next@npm:16.4.6"',
      "  dependencies:",
      '    "@next/env": "npm:16.4.6"',
      "",
      '"next@patch:next@npm%3A16.4.6#~/.yarn/patches/next-npm-16.4.6-abc.patch":',
      "  version: 16.4.6",
      "",
      '"next@npm:next@15.5.28":',
      "  version: 15.5.28",
      "",
      '"next@https://github.com/vercel/next.js.git#commit=0123abc":',
      "  version: 16.4.6",
      "",
      '"web@workspace:.":',
      "  version: 0.0.0-use.local",
      "  dependencies:",
      '    next: "npm:16.4.6"',
      "",
    ].join("\n");
    assert.deepEqual(yarnLockNextVersions(text).versions, [
      { version: "16.4.6", line: 6 },
      { version: "16.4.6", line: 12 },
      { version: "15.5.28", line: 15 },
      {
        version: "16.4.6",
        line: 18,
        from: "https://github.com/vercel/next.js.git#commit=0123abc",
      },
    ]);
  });

  test("bun.lock: root and workspace entries; a scoped package named next is another package", () => {
    const text = [
      "{",
      '  "lockfileVersion": 1,',
      '  "workspaces": {',
      '    "apps/web": {',
      '      "name": "web",',
      '      "dependencies": {',
      '        "next": "16.4.6",',
      "      },",
      "    },",
      "  },",
      '  "packages": {',
      '    "@acme/next": ["@acme/next@2.0.0", "", {}, "sha512-AAAA"],',
      '    "next": ["next@16.4.6", "", {}, "sha512-BBBB"],',
      '    "web/next": ["next@16.2.9", "", {}, "sha512-CCCC"],',
      '    "kit/next": ["@acme/next-fork@1.0.0", "", {}, "sha512-DDDD"],',
      "  }",
      "}",
      "",
    ].join("\n");
    assert.deepEqual(bunLockNextVersions(text).versions, [
      { version: "16.4.6", line: 13 },
      { version: "16.2.9", line: 14 },
      { version: "1.0.0", line: 15, alias: "@acme/next-fork" },
    ]);
  });
});

describe("check-next-floor", () => {
  test("a project that does not depend on next has nothing to check", (t) => {
    const { root } = project(t, {
      "package.json": { name: "api", dependencies: { react: "19.3.0" } },
    });
    const result = check(root);
    assert.deepEqual(result.findings, []);
    assert.equal(
      result.summary,
      "check-next-floor: no package.json depends on next; nothing to check",
    );
  });

  test("a lockfile and a range at or above the floor pass", (t) => {
    const { root } = project(t, {
      "package.json": webPackage("^16.4.5"),
      "package-lock.json": npmLock("16.4.6"),
    });
    const result = check(root);
    assert.deepEqual(result.findings, []);
    assert.equal(
      result.summary,
      "check-next-floor: next 16.4.6 meets the security floor (1 lockfile)",
    );
    assert.deepEqual(result.details.lockfiles, [
      { path: "package-lock.json", packages: ["package.json"], versions: ["16.4.6"] },
    ]);
    assert.deepEqual(result.details.packages, [
      { path: "package.json", installs: true, declared: ["^16.4.5"] },
    ]);
  });

  test("a lockfile and a pin below the floor fail at their lines", (t) => {
    const { root } = project(t, {
      "package.json": webPackage("16.2.9"),
      "package-lock.json": npmLock("16.2.9"),
    });
    const lock = fs.readFileSync(path.join(root, "package-lock.json"), "utf8");
    const pkg = fs.readFileSync(path.join(root, "package.json"), "utf8");
    const result = check(root);
    assert.deepEqual(lines(result), [
      `package-lock.json:${lineWith(lock, '"node_modules/next"')} next 16.2.9 is below the security floor 16.4.5 for Next.js 16.x; upgrade next to 16.4.5 or later`,
      `package.json:${lineWith(pkg, '"next"')} declares next 16.2.9, below the security floor 16.4.5 for Next.js 16.x; raise it to 16.4.5 or later`,
    ]);
    assert.equal(result.summary, "check-next-floor: 2 problems with the Next.js security floor");
  });

  test("a stale lockfile fails even when the range is safe, and the other way round", (t) => {
    const stale = project(t, {
      "package.json": webPackage("^16.4.5"),
      "package-lock.json": npmLock("16.4.4"),
    });
    assert.deepEqual(
      check(stale.root).findings.map((finding) => finding.path),
      ["package-lock.json"],
    );
    const loose = project(t, {
      "package.json": webPackage("^16.0.0"),
      "package-lock.json": npmLock("16.4.6"),
    });
    assert.deepEqual(
      lines(check(loose.root)).map((line) => line.split(" ")[0]),
      ["package.json:5"],
    );
  });

  test("overrides and resolutions are declared specs too", (t) => {
    const { root } = project(t, {
      "package.json": webPackage("16.4.6", {
        overrides: { next: "16.2.9" },
        pnpm: { overrides: { next: "^16.4.5" } },
        resolutions: { "**/next": "~16.3.0" },
      }),
      "package-lock.json": npmLock("16.4.6"),
    });
    const pkg = fs.readFileSync(path.join(root, "package.json"), "utf8");
    assert.deepEqual(
      check(root).findings.map((finding) => [finding.line, finding.message.split(",")[0]]),
      [
        [lineWith(pkg, '"next": "16.2.9"'), "declares next 16.2.9"],
        [lineWith(pkg, '"**/next"'), 'declares next "~16.3.0"'],
      ],
    );
  });

  test("a workspace package uses the nearest lockfile; a declared web root deeper than detection is checked", (t) => {
    const { root } = project(t, {
      ".cross-stack/standard.json": {
        version: "0.0.0",
        tracks: ["web"],
        trackRoots: { web: ["apps/web", "a/b/c/d/e"] },
      },
      "package.json": { name: "monorepo", private: true, workspaces: ["apps/*"] },
      "package-lock.json": npmLock("16.4.6", {
        "apps/web/node_modules/next": nextEntry("16.4.4"),
      }),
      "apps/web/package.json": webPackage("16.4.6"),
      "a/b/c/d/e/package.json": webPackage("15.5.28"),
      "a/b/c/d/e/pnpm-lock.yaml": "lockfileVersion: '9.0'\n\npackages:\n\n  next@15.5.28:\n",
    });
    assert.deepEqual(lines(check(root)), [
      "a/b/c/d/e/package.json:5 declares next 15.5.28, below the security floor 15.5.29 for Next.js 15.x; raise it to 15.5.29 or later",
      "a/b/c/d/e/pnpm-lock.yaml:5 next 15.5.28 is below the security floor 15.5.29 for Next.js 15.x; upgrade next to 15.5.29 or later",
      `package-lock.json:${lineWith(
        fs.readFileSync(path.join(root, "package-lock.json"), "utf8"),
        '"apps/web/node_modules/next"',
      )} next 16.4.4 is below the security floor 16.4.5 for Next.js 16.x; upgrade next to 16.4.5 or later`,
    ]);
  });

  test("a package that installs next needs a lockfile; one that only peers on it does not", (t) => {
    const { root } = project(t, {
      "apps/web/package.json": webPackage("16.4.6"),
      "packages/ui/package.json": { name: "ui", peerDependencies: { next: "^15 || ^16" } },
    });
    assert.deepEqual(lines(check(root)), [
      "apps/web/package.json:5 depends on next, but no lockfile was found in apps/web or a parent directory; commit the lockfile, so the resolved version can be checked",
    ]);
    const library = project(t, {
      "package.json": { name: "ui", peerDependencies: { next: "^15 || ^16" } },
    });
    const result = check(library.root);
    assert.deepEqual(result.findings, []);
    assert.equal(
      result.summary,
      "check-next-floor: no lockfile records next; only peer dependencies name it",
    );
  });

  test("a lockfile that records no next, a binary lockfile and an alias fail", (t) => {
    const empty = project(t, {
      "package.json": webPackage("16.4.6"),
      "package-lock.json": { name: "web", lockfileVersion: 3, packages: { "": {} } },
    });
    assert.deepEqual(lines(check(empty.root)), [
      "package-lock.json:1 records no next, though package.json depends on it; run the install so the lockfile records the version it resolves",
    ]);
    const binary = project(t, { "package.json": webPackage("16.4.6"), "bun.lockb": "\u0000bun" });
    assert.deepEqual(lines(check(binary.root)), [
      "bun.lockb:1 is a binary lockfile, so its resolved next version cannot be read; save a text lockfile with bun install --save-text-lockfile",
    ]);
    const alias = project(t, {
      "package.json": webPackage("npm:@acme/next-fork@1.0.0"),
      "yarn.lock": '"next@npm:@acme/next-fork@1.0.0":\n  version "1.0.0"\n',
    });
    assert.deepEqual(lines(check(alias.root)), [
      "yarn.lock:2 installs @acme/next-fork@1.0.0 under the name next, so the security floor cannot be checked; depend on next itself",
    ]);
  });

  test("an unreadable lockfile is a finding at the line of the error", (t) => {
    const { root } = project(t, {
      "package.json": webPackage("16.4.6"),
      "package-lock.json": '{\n  "packages": {\n',
    });
    const [finding] = check(root).findings;
    assert.equal(finding.path, "package-lock.json");
    assert.match(finding.message, /^invalid JSON: /);
  });
});

describe("check-next-floor on the command line", () => {
  const shipped = readJson(path.join(REPO_ROOT, "schemas/security-floors.json")).next;
  const [major, floor] = Object.entries(shipped).at(-1);
  const [x, y, z] = floor.split(".").map(Number);
  const below = z > 0 ? `${x}.${y}.${z - 1}` : `${x}.${y - 1}.0`;

  test("uses the shipped floors: exit 0 at the floor, 1 below it", (t) => {
    const at = project(t, {
      "package.json": webPackage(floor),
      "package-lock.json": npmLock(floor),
    });
    assert.deepEqual(at.run("check-next-floor"), {
      status: 0,
      stdout: `check-next-floor: next ${floor} meets the security floor (1 lockfile)\n`,
      stderr: "",
    });
    const low = project(t, {
      "package.json": webPackage(below),
      "package-lock.json": npmLock(below),
    });
    const result = low.run("check-next-floor");
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      new RegExp(
        `^check-next-floor package-lock\\.json:\\d+ next ${below.replaceAll(".", "\\.")} is below the security floor ${floor.replaceAll(".", "\\.")} for Next\\.js ${major}\\.x`,
      ),
    );
  });

  test("--json reports the floors and the date they were checked", (t) => {
    const { run } = project(t, {
      "package.json": webPackage(floor),
      "package-lock.json": npmLock(floor),
    });
    const report = JSON.parse(run("check-next-floor", "--json").stdout);
    assert.equal(report.check, "check-next-floor");
    assert.equal(report.ok, true);
    assert.deepEqual(report.details.floors, shipped);
    assert.equal(
      report.details.checked,
      readJson(path.join(REPO_ROOT, "schemas/security-floors.json")).checked,
    );
  });
});
