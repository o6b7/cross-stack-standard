/**
 * scripts/build-agent-skill.mjs: the portable skill's rule reference is split into pages an agent
 * can read whole (the index, one index per track, one page per rule), every page stays under the
 * size cap, every link resolves, and stale pages are removed.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import {
  GENERATED_BANNER,
  MAX_PAGE_BYTES,
  OUTPUT,
  bundledIndex,
  splitTrackPage,
} from "../../../scripts/build-agent-skill.mjs";
import { REPO_ROOT, makeRepo, runScript } from "./helpers.mjs";

const SCRIPT = "scripts/build-agent-skill.mjs";
const SOURCE_BANNER =
  "<!-- Generated from registry/rules.json — do not edit. Regenerate: node scripts/generate-rule-docs.mjs -->";

/** Every file under `dir`, as `/`-separated paths relative to it. */
function filesUnder(dir) {
  const out = [];
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(path.join(current, entry.name), `${prefix}${entry.name}/`);
      else out.push(`${prefix}${entry.name}`);
    }
  };
  walk(dir, "");
  return out.sort();
}

/** A generated track page in the shape generate-rule-docs writes. */
function trackPage({ title = "Laravel rules", ids = ["BE-001", "BE-002"], intro = "Intro." } = {}) {
  const rows = ids.map(
    (id) => `| [${id}](#${id.toLowerCase()}) | Title of ${id} | 1 | REVIEW | FORCED |`,
  );
  const sections = ids.flatMap((id) => [
    "",
    `## ${id}`,
    "",
    `**Title of ${id}.**`,
    "",
    `Summary of ${id}.`,
    "",
    "| Property | Value |",
    "| --- | --- |",
    "| Decision | [ADR 0040](../decisions/0040-backend-layering.md) |",
  ]);
  return [
    SOURCE_BANNER,
    "",
    `# ${title}`,
    "",
    intro,
    "",
    "2 rules. Back to the [rule index](README.md).",
    "",
    "| ID | Title | Tier | Enforcement | Target |",
    "| --- | --- | --- | --- | --- |",
    ...rows,
    ...sections,
    "",
  ].join("\n");
}

/** A generated rule index with a Tier-1 table and the full index table. */
function indexPage() {
  return [
    SOURCE_BANNER,
    "",
    "# Rules",
    "",
    "## Tier-1 invariants",
    "",
    "| ID | Title |",
    "| --- | --- |",
    "| [BE-001](laravel.md#be-001) | Title of BE-001 |",
    "",
    "## Index",
    "",
    "| ID | Title |",
    "| --- | --- |",
    "| [BE-001](laravel.md#be-001) | Title of BE-001 |",
    "| [BE-002](laravel.md#be-002) | Title of BE-002 |",
    "",
  ].join("\n");
}

/** A scratch repository holding what the build reads. */
function scratch(t, { laravel = trackPage() } = {}) {
  const repo = makeRepo({ schema: false });
  t.after(repo.cleanup);
  repo.write("LICENSE", "MIT License\n");
  repo.write(
    "skills/cross-stack-standard/SKILL.md",
    "---\nname: cross-stack-standard\ndescription: A test skill.\n---\n\nBody.\n",
  );
  repo.write("docs/rules/README.md", indexPage());
  repo.write("docs/rules/laravel.md", laravel);
  return repo;
}

describe("splitting a track page", () => {
  it("keeps the table as the track index, linking each row to the rule's own page", () => {
    const [[name, index], ...pages] = splitTrackPage("laravel", trackPage());
    assert.equal(name, "laravel.md");
    assert.match(index, /^\| \[BE-001\]\(laravel\/BE-001\.md\) \| Title of BE-001 \|/m);
    assert.match(index, /One page per rule, `laravel\/<ID>\.md`, holds its summary/);
    assert.ok(index.indexOf("One page per rule") < index.indexOf("| ID |"), "the note leads");
    assert.doesNotMatch(index, /^## /m, "no rule section stays in the index");
    assert.deepEqual(
      pages.map(([page]) => page),
      ["laravel/BE-001.md", "laravel/BE-002.md"],
    );
  });

  it("gives each rule a page of its own section, with a title and a way back", () => {
    const pages = new Map(splitTrackPage("laravel", trackPage()));
    const page = pages.get("laravel/BE-002.md");
    assert.ok(page.startsWith(`${GENERATED_BANNER}\n\n# BE-002\n\n**Title of BE-002.**`), page);
    assert.match(page, /Summary of BE-002\./);
    assert.doesNotMatch(page, /BE-001/, "one rule per page");
    assert.ok(page.endsWith("\n\nBack to [Laravel rules](../laravel.md).\n"), page);
  });

  it("fails on a page with no title heading", () => {
    assert.throws(() => splitTrackPage("laravel", "no heading\n"), /no title heading/);
  });
});

describe("the bundled rule index", () => {
  it("drops the full table and links rules to their own pages", () => {
    const index = bundledIndex(indexPage());
    assert.match(index, /\| \[BE-001\]\(laravel\/BE-001\.md\) \| Title of BE-001 \|/);
    assert.doesNotMatch(index, /BE-002/, "the full index table is gone");
    assert.match(index, /## Index\n\nEach track has an index with one row per rule/);
  });

  it("fails when the generated index has no Index section", () => {
    assert.throws(() => bundledIndex("# Rules\n"), /no "## Index" section/);
  });
});

describe("the build", () => {
  it("writes one page per rule, rewrites decision links, and checks clean afterwards", (t) => {
    const repo = scratch(t);
    const built = runScript(SCRIPT, ["--root", repo.root]);
    assert.equal(built.status, 0, built.stderr);
    const out = path.join(repo.root, ...OUTPUT.split("/"));
    assert.deepEqual(filesUnder(out), [
      "README.md",
      "laravel.md",
      "laravel/BE-001.md",
      "laravel/BE-002.md",
    ]);
    const page = fs.readFileSync(path.join(out, "laravel", "BE-001.md"), "utf8");
    assert.match(
      page,
      /\(https:\/\/github\.com\/o6b7\/cross-stack-standard\/blob\/main\/docs\/decisions\/0040-backend-layering\.md\)/,
    );
    assert.equal(runScript(SCRIPT, ["--check", "--root", repo.root]).status, 0);
  });

  it("removes a page whose rule is gone, and the directory it leaves empty", (t) => {
    const repo = scratch(t);
    repo.write(`${OUTPUT}/mobile/MOB-001.md`, "stale\n");
    repo.write(`${OUTPUT}/laravel/BE-999.md`, "stale\n");
    const check = runScript(SCRIPT, ["--check", "--root", repo.root]);
    assert.equal(check.status, 1);
    assert.match(check.stderr, /mobile\/MOB-001\.md/);
    assert.equal(runScript(SCRIPT, ["--root", repo.root]).status, 0);
    const out = path.join(repo.root, ...OUTPUT.split("/"));
    assert.ok(!fs.existsSync(path.join(out, "mobile")), "the emptied directory is removed");
    assert.ok(!fs.existsSync(path.join(out, "laravel", "BE-999.md")));
    assert.ok(fs.existsSync(path.join(out, "laravel", "BE-001.md")));
  });

  it("refuses a page over the size cap and writes nothing", (t) => {
    const repo = scratch(t, { laravel: trackPage({ intro: "x".repeat(MAX_PAGE_BYTES) }) });
    const result = runScript(SCRIPT, ["--root", repo.root]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /laravel\.md is \d+ bytes, over the 25000-byte cap/);
    assert.match(result.stderr, /Split the page in the build instead of raising the cap/);
    assert.ok(!fs.existsSync(path.join(repo.root, ...OUTPUT.split("/"))), "nothing written");
  });

  it("names at most ten stale pages, then counts the rest", (t) => {
    const ids = Array.from({ length: 14 }, (_, n) => `BE-${String(n + 1).padStart(3, "0")}`);
    const repo = scratch(t, { laravel: trackPage({ ids }) });
    const result = runScript(SCRIPT, ["--check", "--root", repo.root]);
    assert.equal(result.status, 1);
    assert.match(result.stderr, / and \d+ more\n/);
  });
});

describe("the bundled reference in this repository", () => {
  const out = path.join(REPO_ROOT, ...OUTPUT.split("/"));
  const registry = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "registry", "rules.json"), "utf8"),
  );

  it("has a page for every rule, and no page over the cap", () => {
    const files = filesUnder(out);
    for (const rule of registry.rules) {
      assert.ok(files.includes(`${rule.track}/${rule.id}.md`), `${rule.id} has its own page`);
    }
    for (const file of files) {
      const bytes = fs.statSync(path.join(out, ...file.split("/"))).size;
      assert.ok(bytes <= MAX_PAGE_BYTES, `${file} is ${bytes} bytes`);
    }
  });

  it("has no broken relative link", () => {
    const broken = [];
    for (const file of filesUnder(out)) {
      const absolute = path.join(out, ...file.split("/"));
      for (const [, link] of fs.readFileSync(absolute, "utf8").matchAll(/\]\(([^)]+)\)/g)) {
        if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue;
        if (link.includes("#") || !fs.existsSync(path.resolve(path.dirname(absolute), link))) {
          broken.push(`${file} -> ${link}`);
        }
      }
    }
    assert.deepEqual(broken, []);
  });
});
