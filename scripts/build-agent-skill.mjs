#!/usr/bin/env node
/**
 * Builds the provider-neutral Agent Skill's bundled rule reference from docs/rules/ and copies the
 * repository license into the installable skill directory. Generated copies keep Gemini CLI and
 * other Agent Skills hosts independent of the Claude plugin directory layout. Node.js built-ins
 * only.
 *
 * An agent reads a bundled page whole, so the build splits the generated docs into pages it can
 * afford: the rule index without its full table, one index per track (a table row per rule), and
 * one page per rule (`<track>/<ID>.md`) with its summary, gate, adoption note and evasions. A page
 * over MAX_PAGE_BYTES fails the build.
 *
 * Exit codes: 0 up to date / written, 1 stale output or a page over the size cap, 2 usage or
 * internal error.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const SELF = "scripts/build-agent-skill.mjs";
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SOURCE = "docs/rules";
export const OUTPUT = "skills/cross-stack-standard/references/rules";
const SKILL_DIR = "skills/cross-stack-standard";
const LICENSE_SOURCE = "LICENSE";
const LICENSE_OUTPUT = "skills/cross-stack-standard/LICENSE";
const GITHUB_DECISION_BASE =
  "https://github.com/o6b7/cross-stack-standard/blob/main/docs/decisions/";
export const GENERATED_BANNER =
  "<!-- Generated copy of docs/rules/. Do not edit; run npm run build:agent-skill. -->";

/** Largest bundled page, in bytes: about 7,000 tokens, read whole by an agent in one lookup. */
export const MAX_PAGE_BYTES = 25_000;

/** A rule section heading in a generated track page. */
const RULE_HEADING = /^## ([A-Z0-9]+-\d{3})$/;

/** The generated rule index's full table, which the per-track indexes replace. */
const INDEX_HEADING = "## Index";

const HELP = `Usage: node ${SELF} [--check] [--root <dir>]

Builds the portable Agent Skill's rule reference from docs/rules/: the rule index, one index per
track and one page per rule, each at most ${MAX_PAGE_BYTES} bytes.

Options:
  --check        Write nothing; fail when the bundled pages are out of date
  --root <dir>   Repository root (default: the repository holding this script)
  --help         Show this help

Exit codes: 0 up to date or written, 1 stale output or a page over the size cap, 2 usage or
internal error.
`;

function parseOptions(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    options: {
      check: { type: "boolean", default: false },
      help: { type: "boolean", default: false },
      root: { type: "string" },
    },
    allowPositionals: true,
    strict: true,
  });
  if (positionals.length) throw new Error(`Unexpected argument: ${positionals[0]}`);
  return { ...values, root: path.resolve(values.root ?? DEFAULT_ROOT) };
}

/** `[BE-001](laravel.md#be-001)` in the rule index becomes a link to the rule's own page. */
function linkRulePages(content) {
  return content.replace(
    /\]\(([a-z]+)\.md#([a-z0-9]+-\d{3})\)/g,
    (_, track, id) => `](${track}/${id.toUpperCase()}.md)`,
  );
}

/**
 * The rule index without its full table: the counts, the Tier-1 invariants and links to the
 * per-track indexes.
 *
 * @param {string} content The generated docs/rules/README.md, banner and links already rewritten.
 * @returns {string}
 */
export function bundledIndex(content) {
  const lines = content.split("\n");
  const at = lines.indexOf(INDEX_HEADING);
  if (at === -1) throw new Error(`${SOURCE}/README.md has no "${INDEX_HEADING}" section`);
  const head = lines.slice(0, at).join("\n").trimEnd();
  return `${linkRulePages(head)}

${INDEX_HEADING}

Each track has an index with one row per rule (ID, title, tier, labels): [Laravel](laravel.md),
[Web](web.md), [Mobile](mobile.md), [Web and mobile](client.md) and [Shared](shared.md). Each rule
has its own page, \`<track>/<ID>.md\` (for example [BE-001](laravel/BE-001.md)), with its summary,
gate, adoption note and known evasions.
`;
}

/**
 * Splits a generated track page into its index (the table, with links to the rule pages) and one
 * page per rule.
 *
 * @param {string} track File stem, such as `laravel`.
 * @param {string} content The generated page, banner and decision links already rewritten.
 * @returns {Array<[string, string]>} Output-relative path → content, the index first.
 */
export function splitTrackPage(track, content) {
  const lines = content.split("\n");
  const starts = lines.flatMap((line, index) => (RULE_HEADING.test(line) ? [index] : []));
  const title = lines.find((line) => line.startsWith("# "))?.slice(2);
  if (!title) throw new Error(`${SOURCE}/${track}.md has no title heading`);

  const head = lines.slice(0, starts[0] ?? lines.length);
  const tableAt = head.findIndex((line) => line.startsWith("| ID |"));
  const note = `One page per rule, \`${track}/<ID>.md\`, holds its summary, gate, adoption note and known evasions.`;
  if (tableAt !== -1) head.splice(tableAt, 0, note, "");
  const index = head
    .join("\n")
    .trimEnd()
    .replace(/\]\(#([a-z0-9]+-\d{3})\)/g, (_, id) => `](${track}/${id.toUpperCase()}.md)`);
  const pages = [[`${track}.md`, `${index}\n`]];

  starts.forEach((start, n) => {
    const id = RULE_HEADING.exec(lines[start])[1];
    const body = lines
      .slice(start + 1, starts[n + 1] ?? lines.length)
      .join("\n")
      .trim();
    pages.push([
      `${track}/${id}.md`,
      `${GENERATED_BANNER}\n\n# ${id}\n\n${body}\n\nBack to [${title}](../${track}.md).\n`,
    ]);
  });
  return pages;
}

/**
 * Every bundled page, from the generated rule docs.
 *
 * @param {string} root
 * @returns {Array<[string, string]>} Output-relative path (`/`-separated) → content.
 */
export function generatedFiles(root) {
  const sourceDir = path.join(root, SOURCE);
  if (!fs.existsSync(sourceDir) || !fs.statSync(sourceDir).isDirectory()) {
    throw new Error(`Rule docs directory is missing: ${SOURCE}`);
  }
  return fs
    .readdirSync(sourceDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name)
    .sort()
    .flatMap((name) => {
      let content = fs.readFileSync(path.join(sourceDir, name), "utf8");
      content = content.replace(
        /^<!-- Generated from registry\/rules\.json — do not edit\. Regenerate: node scripts\/generate-rule-docs\.mjs -->/,
        GENERATED_BANNER,
      );
      content = content.replaceAll("../decisions/", GITHUB_DECISION_BASE);
      if (name === "README.md") return [[name, bundledIndex(content)]];
      return splitTrackPage(name.slice(0, -".md".length), content);
    });
}

/** Every Markdown file under the output directory, as `/`-separated relative paths. */
function actualFiles(root) {
  const outDir = path.join(root, OUTPUT);
  if (!fs.existsSync(outDir)) return [];
  if (!fs.statSync(outDir).isDirectory())
    throw new Error(`Output path is not a directory: ${OUTPUT}`);
  const found = [];
  const walk = (dir, prefix) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const relative = `${prefix}${entry.name}`;
      if (entry.isDirectory()) walk(path.join(dir, entry.name), `${relative}/`);
      else if (entry.isFile() && entry.name.endsWith(".md")) found.push(relative);
    }
  };
  walk(outDir, "");
  return found.sort();
}

/** Removes the directories a stale page leaves empty, up to the output directory. */
function removeEmptyParents(root, relative) {
  let dir = path.dirname(path.join(root, OUTPUT, relative));
  const top = path.join(root, OUTPUT);
  while (dir !== top && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
    dir = path.dirname(dir);
  }
}

function scalarValue(raw, label) {
  const value = raw.trim();
  if (value.startsWith('"')) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed !== "string") throw new Error("not a string");
      return parsed;
    } catch {
      throw new Error(`Invalid quoted ${label} in ${SKILL_DIR}/SKILL.md`);
    }
  }
  if (value.startsWith("'")) {
    if (!value.endsWith("'") || value.length < 2) {
      throw new Error(`Invalid quoted ${label} in ${SKILL_DIR}/SKILL.md`);
    }
    return value.slice(1, -1).replaceAll("''", "'");
  }
  return value;
}

function validateSkillEntrypoint(root) {
  const rel = `${SKILL_DIR}/SKILL.md`;
  const file = path.join(root, rel);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    throw new Error(`Skill entrypoint is missing: ${rel}`);
  }
  const source = fs.readFileSync(file, "utf8");
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!frontmatter) throw new Error(`${rel} must start with YAML frontmatter`);

  const nameLine = /^name:\s*(.+?)\s*$/m.exec(frontmatter[1]);
  const descriptionLine = /^description:\s*(.+?)\s*$/m.exec(frontmatter[1]);
  if (!nameLine || !descriptionLine) {
    throw new Error(`${rel} frontmatter must define name and description`);
  }
  const name = scalarValue(nameLine[1], "name");
  const description = scalarValue(descriptionLine[1], "description");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || name.length > 64) {
    throw new Error(`${rel} name must be a lowercase hyphenated name of at most 64 characters`);
  }
  if (name !== path.basename(path.join(root, SKILL_DIR))) {
    throw new Error(`${rel} name must match its folder (${path.basename(SKILL_DIR)})`);
  }
  if (!description || description.length > 1024) {
    throw new Error(`${rel} description must contain 1 to 1024 characters`);
  }
  if (!frontmatter[2].trim()) throw new Error(`${rel} has no instruction body`);

  for (const [, link] of frontmatter[2].matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = link.split("#", 1)[0];
    if (!target || /^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(target)) continue;
    if (!fs.existsSync(path.resolve(root, SKILL_DIR, target))) {
      throw new Error(`${rel} links to a missing file: ${target}`);
    }
  }
}

/**
 * Builds or checks the bundled pages and the skill license.
 *
 * @param {{ root: string, check: boolean }} options
 * @returns {number} Exit code.
 */
export function run({ root, check }) {
  validateSkillEntrypoint(root);
  const expected = generatedFiles(root);

  const oversized = expected.filter(([, content]) => Buffer.byteLength(content) > MAX_PAGE_BYTES);
  if (oversized.length) {
    for (const [name, content] of oversized) {
      console.error(
        `${SELF}: ${OUTPUT}/${name} is ${Buffer.byteLength(content)} bytes, over the ${MAX_PAGE_BYTES}-byte cap`,
      );
    }
    console.error(
      "Split the page in the build instead of raising the cap: an agent reads it whole.",
    );
    return 1;
  }

  const expectedNames = expected.map(([name]) => name);
  const actualNames = actualFiles(root);
  const mismatches = [];

  for (const [name, content] of expected) {
    const outputPath = path.join(root, OUTPUT, ...name.split("/"));
    if (!fs.existsSync(outputPath) || fs.readFileSync(outputPath, "utf8") !== content) {
      mismatches.push(name);
      if (!check) {
        fs.mkdirSync(path.dirname(outputPath), { recursive: true });
        fs.writeFileSync(outputPath, content);
      }
    }
  }

  const staleNames = actualNames.filter((name) => !expectedNames.includes(name));
  for (const name of staleNames) {
    mismatches.push(name);
    if (!check) {
      fs.rmSync(path.join(root, OUTPUT, ...name.split("/")));
      removeEmptyParents(root, name);
    }
  }

  const licenseSource = path.join(root, LICENSE_SOURCE);
  if (!fs.existsSync(licenseSource) || !fs.statSync(licenseSource).isFile()) {
    throw new Error(`Root license is missing: ${LICENSE_SOURCE}`);
  }
  const licenseOutput = path.join(root, LICENSE_OUTPUT);
  const license = fs.readFileSync(licenseSource, "utf8");
  if (!fs.existsSync(licenseOutput) || fs.readFileSync(licenseOutput, "utf8") !== license) {
    mismatches.push("LICENSE");
    if (!check) {
      fs.mkdirSync(path.dirname(licenseOutput), { recursive: true });
      fs.writeFileSync(licenseOutput, license);
    }
  }

  if (check && mismatches.length) {
    const shown = mismatches.slice(0, 10).join(", ");
    const more = mismatches.length > 10 ? ` and ${mismatches.length - 10} more` : "";
    console.error(`${SELF}: bundled skill files are stale: ${shown}${more}`);
    console.error(`Run: node ${SELF}`);
    return 1;
  }
  console.log(
    `${SELF}: ${expected.length} reference pages and skill license ${check ? "current" : "synchronized"}.`,
  );
  return 0;
}

/**
 * Whether this module is the process entry point (symlinks resolved).
 *
 * @returns {boolean}
 */
function isEntryPoint() {
  if (!process.argv[1]) return false;
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  try {
    const options = parseOptions(process.argv.slice(2));
    if (options.help) {
      process.stdout.write(HELP);
      process.exit(0);
    }
    process.exitCode = run(options);
  } catch (error) {
    console.error(`${SELF}: ${error.message}`);
    process.exitCode = 2;
  }
}
