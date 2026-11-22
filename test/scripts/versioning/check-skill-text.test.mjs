/**
 * scripts/check-skill-text.mjs: which releases it knows, what it allows, which files it scans,
 * the command line, and this repository.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterEach, describe, test } from "node:test";

import {
  checkSkillText,
  proseOf,
  releasePattern,
  releases,
  scanText,
  scannedFiles,
} from "../../../scripts/check-skill-text.mjs";
import { REPO_ROOT, makeTree, removeTree } from "./helpers.mjs";

const SCRIPT = path.join(REPO_ROOT, "scripts", "check-skill-text.mjs");
const PATTERN = releasePattern(["0.1.0", "0.2.0"]);

const trees = [];
afterEach(() => {
  while (trees.length > 0) removeTree(trees.pop());
});

/**
 * A temporary repository with the given files, removed after the test.
 *
 * @param {Record<string, string>} files
 * @returns {string}
 */
function tree(files) {
  const root = makeTree(files);
  trees.push(root);
  return root;
}

/**
 * The lines flagged in a text.
 *
 * @param {string} text
 * @returns {number[]}
 */
function flagged(text) {
  return scanText(text, PATTERN, "x.md").map((finding) => finding.line);
}

describe("releases", () => {
  test("reads the CHANGELOG version headings and VERSION without its suffix", () => {
    const root = tree({
      "CHANGELOG.md":
        "# Changelog\n\n## [Unreleased]\n\n## [0.2.0] - 2026-11-30\n\n## [0.1.0] - 2026-10-13\n",
      VERSION: "0.3.0-dev.0\n",
    });
    assert.deepEqual(releases(root), ["0.1.0", "0.2.0", "0.3.0"]);
  });

  test("is empty without either file, and the check then finds nothing", () => {
    const root = tree({ "docs/guide.md": "In 0.1.0 the rules are REVIEW.\n" });
    assert.deepEqual(releases(root), []);
    assert.equal(releasePattern([]), null);
    assert.deepEqual(checkSkillText(root).findings, []);
  });
});

describe("scanText", () => {
  test("flags a release named in prose, with or without v and a pre-release suffix", () => {
    assert.deepEqual(
      flagged(
        [
          "In 0.1.0 the rules are REVIEW guidance.",
          "## Honesty labels and the 0.1.0 status",
          "What v0.2.0 installs, and what 0.2.0-dev.0 adds.",
          "The release ships in 0.2.0.",
        ].join("\n"),
      ),
      [1, 2, 3, 3, 4],
    );
  });

  test("allows other versions and releases inside longer versions, paths or refs", () => {
    assert.deepEqual(
      flagged(
        [
          "Next.js 16.3.8, Pest 5.2.1 and @playwright/mcp@0.0.83.",
          "Laravel 10.1.0 and the 0.1.0.json hash file, release-v0.1.0 and #v0.2.0.",
          "The data/template-hashes/0.1.0 directory.",
        ].join("\n"),
      ),
      [],
    );
  });

  test("allows code spans, fenced code, links, URLs, the stamp line and since or later", () => {
    assert.deepEqual(
      flagged(
        [
          "Do not pin `v0.1.0`; pin ``v0.2.0`` instead.",
          "```json",
          '{ "version": "0.2.0" }',
          "```",
          "~~~~",
          "In 0.1.0 inside a tilde fence.",
          "~~~~",
          "See [the notes](https://example.com/releases/v0.2.0) and <https://example.com/0.1.0>.",
          "cross-stack-standard v0.2.0-dev.0",
          "The option exists since 0.2.0; `agentModels` (0.2.0 and later), 0.2.0 or later, 0.2.0 onward.",
          "In 0.1.0 this was different. <!-- version-ok: history of the first release -->",
        ].join("\n"),
      ),
      [],
    );
  });

  test("requires a reason after version-ok, and resumes after a fence closes", () => {
    assert.deepEqual(
      flagged(
        [
          "In 0.1.0 it changed. version-ok:",
          "```",
          "0.1.0",
          "```",
          "Since then, 0.1.0 is old.",
        ].join("\n"),
      ),
      [1, 5],
    );
  });

  test("reports the release, the line and how to fix it", () => {
    assert.deepEqual(scanText("one\nIn 0.1.0 it was.\n", PATTERN, "docs/a.md"), [
      {
        path: "docs/a.md",
        line: 2,
        version: "0.1.0",
        message:
          'names release 0.1.0; say "today", "yet" or "until its gate ships" instead, or add "version-ok: <reason>"',
      },
    ]);
  });

  test("strips code, link destinations and URLs from prose", () => {
    assert.equal(proseOf("a `b` [c](d) https://e/f g").replace(/\s+/g, " "), "a [c] g");
  });
});

describe("scannedFiles", () => {
  test("covers the skills, agents, templates, portable skill, docs and root guides", () => {
    const md = "text\n";
    const root = tree({
      "README.md": md,
      "ROADMAP.md": md,
      "CHANGELOG.md": md,
      "notes.txt": md,
      "docs/guide.md": md,
      "docs/tracks/web.md": md,
      "docs/rules/web.md": md,
      "docs/decisions/0001-x.md": md,
      "docs/maintainers/release.md": md,
      "plugins/cross-stack-standard/README.md": md,
      "plugins/cross-stack-standard/skills/adopt/SKILL.md": md,
      "plugins/cross-stack-standard/skills/x/references/y.md": md,
      "plugins/cross-stack-standard/agents/mechanic.md": md,
      "plugins/cross-stack-standard/templates/claude/claude-md-block.md": md,
      "plugins/cross-stack-standard/templates/claude/standard.example.json": "{}",
      "plugins/cross-stack-standard/scripts/README.md": md,
      "skills/cross-stack-standard/SKILL.md": md,
      "skills/cross-stack-standard/references/rules/web.md": md,
      "docs/node_modules/pkg/README.md": md,
      "docs/.hidden/note.md": md,
    });
    assert.deepEqual(scannedFiles(root), [
      "README.md",
      "ROADMAP.md",
      "docs/guide.md",
      "docs/tracks/web.md",
      "plugins/cross-stack-standard/README.md",
      "plugins/cross-stack-standard/agents/mechanic.md",
      "plugins/cross-stack-standard/skills/adopt/SKILL.md",
      "plugins/cross-stack-standard/skills/x/references/y.md",
      "plugins/cross-stack-standard/templates/claude/claude-md-block.md",
      "skills/cross-stack-standard/SKILL.md",
    ]);
  });
});

describe("check-skill-text command", () => {
  const run = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });

  test("prints each finding and a summary, and exits 1", () => {
    const root = tree({
      "CHANGELOG.md": "## [0.1.0] - 2026-10-13\n",
      VERSION: "0.2.0-dev.0\n",
      "plugins/cross-stack-standard/skills/adopt/SKILL.md":
        "# Adopt\n\nIn 0.1.0 the kit has no gates.\n",
      "docs/guide.md": "Pin `v0.1.0`.\n",
    });
    const result = run(["--root", root]);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(
      result.stdout,
      'plugins/cross-stack-standard/skills/adopt/SKILL.md:3 names release 0.1.0; say "today", "yet" or "until its gate ships" instead, or add "version-ok: <reason>"\n' +
        "check-skill-text: 2 files, releases 0.1.0, 0.2.0; 1 finding(s)\n",
    );
  });

  test("prints JSON and exits 0 when clean; --help exits 0; an unknown option exits 2", () => {
    const root = tree({ VERSION: "0.2.0\n", "docs/guide.md": "Today the rules are REVIEW.\n" });
    const result = run(["--root", root, "--json"]);
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
      ok: true,
      releases: ["0.2.0"],
      files: 1,
      findings: [],
    });
    assert.equal(run(["--help"]).status, 0);
    assert.equal(run(["--bogus"]).status, 2);
  });

  test("passes on this repository", () => {
    const result = run(["--root", REPO_ROOT]);
    assert.equal(result.status, 0, result.stdout);
  });
});
