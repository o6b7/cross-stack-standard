/**
 * Freshness of the Next.js security floor (ADR 0071): schemas/security-floors.json is the one
 * source of the floor, and the docs, the templates, the new-project scaffold and the web fixtures
 * must agree with it. A floor raise that misses one of them fails here.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  nextFloorProblem,
  nextRangeProblem,
} from "../../../plugins/cross-stack-standard/templates/shared/cross-stack/bin/cross-stack.mjs";
import { REPO_ROOT, readJson } from "./helpers.mjs";

const SOURCE = readJson(path.join(REPO_ROOT, "schemas/security-floors.json"));
const FLOORS = SOURCE.next;
const LEDGER = "docs/maintainers/verified-versions.md";
const TEMPLATES = "plugins/cross-stack-standard/templates";

/** Paths that record history rather than current facts, or are not the repository's own. */
const SKIPPED = new Set(["CHANGELOG.md", "docs/decisions", "test", "_work", "_input"]);
/** Directory names skipped at any depth: dependencies and vendored copies. */
const SKIPPED_NAMES = new Set(["node_modules", "vendor"]);

/** The repository's files under `dir` whose names end with `suffix`. */
function repoFiles(dir, suffix) {
  const files = [];
  for (const entry of fs.readdirSync(path.join(REPO_ROOT, dir), { withFileTypes: true })) {
    const relative = dir === "" ? entry.name : `${dir}/${entry.name}`;
    if (SKIPPED.has(relative) || SKIPPED_NAMES.has(entry.name) || entry.name.startsWith(".")) {
      continue;
    }
    if (entry.isDirectory()) files.push(...repoFiles(relative, suffix));
    else if (entry.isFile() && entry.name.endsWith(suffix)) files.push(relative);
  }
  return files;
}

/**
 * The floor statements of one line that speaks of a floor or a minimum patched release:
 * "`>=16.4.5` on 16.x", "16.4.5 on 16.x" and "16.x: >=16.4.5" (or `&gt;=` inside a table).
 */
function floorStatements(line) {
  if (!/floor|minimum patched/i.test(line)) return [];
  const statements = [];
  for (const match of line.matchAll(/`?(?:>=|&gt;=)?\s*(\d+\.\d+\.\d+)`?\s+on\s+(\d+)\.x\b/g)) {
    statements.push({ major: match[2], version: match[1] });
  }
  for (const match of line.matchAll(/\b(\d+)\.x:\s*(?:>=|&gt;=)\s*(\d+\.\d+\.\d+)/g)) {
    statements.push({ major: match[1], version: match[2] });
  }
  return statements;
}

const read = (relative) => fs.readFileSync(path.join(REPO_ROOT, relative), "utf8");

describe("the security floor in the docs", () => {
  test("every statement of a supported line's floor matches the data", () => {
    const wrong = [];
    for (const file of repoFiles("", ".md")) {
      read(file)
        .split("\n")
        .forEach((line, index) => {
          for (const { major, version } of floorStatements(line)) {
            if (Object.hasOwn(FLOORS, major) && FLOORS[major] !== version) {
              wrong.push(
                `${file}:${index + 1} states ${version} for ${major}.x, the data says ${FLOORS[major]}`,
              );
            }
          }
        });
    }
    assert.deepEqual(wrong, []);
  });

  test("the version ledger's Next.js row states the floor of exactly the supported lines", () => {
    const row = read(LEDGER)
      .split("\n")
      .find((line) => line.startsWith("| Next.js |"));
    assert.ok(row, `${LEDGER} has a "| Next.js |" row`);
    const stated = Object.fromEntries(
      floorStatements(row).map(({ major, version }) => [major, version]),
    );
    assert.deepEqual(stated, FLOORS);
  });

  test("the ledger records the floors as checked on the data's date", () => {
    assert.match(SOURCE.checked, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(
      read(LEDGER).includes(
        `| Minimum patched Next.js per supported line (as of ${SOURCE.checked}) |`,
      ),
      `${LEDGER} has the minimum-patched row dated ${SOURCE.checked}`,
    );
  });
});

describe("the security floor in the templates and fixtures", () => {
  // No template declares next until the web kit ships; from then on every range it declares is held
  // to the floor here.
  test("every next range a template declares allows only releases at or above the floor", () => {
    for (const file of repoFiles(TEMPLATES, ".json")) {
      for (const match of read(file).matchAll(/"next"\s*:\s*"([^"]*)"/g)) {
        assert.equal(
          nextRangeProblem(match[1], FLOORS),
          null,
          `${file} declares next "${match[1]}"`,
        );
      }
    }
  });

  test("every create-next-app pin is at or above the floor", () => {
    const pins = [];
    for (const file of repoFiles("plugins", ".md")) {
      for (const match of read(file).matchAll(/create-next-app@(\d+\.\d+\.\d+)/g)) {
        pins.push({ file, version: match[1] });
      }
    }
    assert.ok(pins.length > 0, "the new-project skill pins create-next-app");
    for (const { file, version } of pins) {
      assert.equal(
        nextFloorProblem(version, FLOORS),
        null,
        `${file} pins create-next-app@${version}`,
      );
    }
  });

  test("the clean web fixture meets the floor; the violation fixture stays below it", () => {
    const fixture = (dir) =>
      readJson(path.join(REPO_ROOT, "test/fixtures/web", dir, "package-lock.json"));
    const clean = fixture("clean").packages["node_modules/next"].version;
    const violation = fixture("violations/SEC-045").packages["node_modules/next"].version;
    assert.equal(nextFloorProblem(clean, FLOORS), null, `clean fixture next ${clean}`);
    assert.match(nextFloorProblem(violation, FLOORS) ?? "", /below the security floor/);
  });
});
