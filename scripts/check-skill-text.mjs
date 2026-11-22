#!/usr/bin/env node
/**
 * check-skill-text — fails when the skills, their references, the agents, the kit's Markdown
 * templates or the user documentation name a release of the Standard in their prose.
 *
 * A sentence such as "In 0.1.0 the rules are REVIEW" goes stale with the next release, and the
 * skills are read by the agent as the current state. Status is stated without a release number
 * ("today", "yet", "until its gate ships"); the labels themselves come from the rule data.
 *
 * A release is a version heading in CHANGELOG.md (`## [0.1.0]`) or the version in VERSION, with or
 * without a `v` prefix or a pre-release suffix. These stay allowed: code spans and fenced code
 * blocks (pins such as `v0.2.0`), link destinations and URLs, the version stamp line that
 * `stamp-version` maintains (`cross-stack-standard v0.2.0`), and a line that carries
 * `version-ok: <reason>`. CHANGELOG.md, the generated rule pages, the decision records and the
 * maintainer guides are history or generated, and are not scanned.
 *
 * Exit codes: 0 clean, 1 findings, 2 usage or internal error.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isEntryPoint } from "./lib/entry.mjs";

const TOOL = "check-skill-text";
const DEFAULT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Directories whose Markdown is scanned, recursively, relative to the root. */
export const SCAN_DIRS = Object.freeze([
  "plugins/cross-stack-standard/skills",
  "plugins/cross-stack-standard/agents",
  "plugins/cross-stack-standard/templates",
  "skills/cross-stack-standard",
  "docs",
]);

/** Directories whose own Markdown files are scanned, without descending. */
export const SCAN_FILES_IN = Object.freeze([".", "plugins/cross-stack-standard"]);

/** Paths that are history or generated, and are not scanned. */
export const EXCLUDES = Object.freeze([
  "CHANGELOG.md",
  "docs/rules/",
  "docs/decisions/",
  "docs/maintainers/",
  "skills/cross-stack-standard/references/rules/",
]);

const HELP = `Usage: node scripts/check-skill-text.mjs [--root <dir>] [--json]

Fails when the skills, references, agents, Markdown templates or user documentation name a release
of the Standard (a CHANGELOG version heading or VERSION) outside code, links and the version stamp.
State status without a release number, or add "version-ok: <reason>" to the line.

Exit codes: 0 clean, 1 findings, 2 usage or internal error.
`;

/**
 * @typedef {object} Finding
 * @property {string} path Root-relative posix path.
 * @property {number} line 1-based line.
 * @property {string} version The release named.
 * @property {string} message
 */

/**
 * The Standard's releases: every `## [x.y.z]` heading of CHANGELOG.md and the version in VERSION
 * (without its pre-release suffix).
 *
 * @param {string} root
 * @returns {string[]} Distinct versions, sorted.
 */
export function releases(root) {
  const versions = new Set();
  const read = (file) => {
    try {
      return fs.readFileSync(path.join(root, file), "utf8");
    } catch (error) {
      if (error.code === "ENOENT") return "";
      throw error;
    }
  };
  for (const match of read("CHANGELOG.md").matchAll(/^## \[(\d+\.\d+\.\d+)\]/gm)) {
    versions.add(match[1]);
  }
  const current = /^(\d+\.\d+\.\d+)/.exec(read("VERSION").trim());
  if (current) versions.add(current[1]);
  return [...versions].sort();
}

/**
 * A pattern that matches any of the releases as a word, with an optional `v` prefix and
 * pre-release suffix; not inside a longer version, a path, a ref or a package specifier.
 *
 * @param {string[]} versions
 * @returns {RegExp | null} `null` when there is no release.
 */
export function releasePattern(versions) {
  if (versions.length === 0) return null;
  const alternatives = versions.map((version) => version.replaceAll(".", "\\.")).join("|");
  return new RegExp(`(?<![\\w.@/#-])v?(${alternatives})(?:-[0-9A-Za-z.]+)?(?!\\.?\\w)`, "g");
}

/**
 * The prose of a Markdown line: code spans, link destinations and URLs removed.
 *
 * @param {string} line
 * @returns {string}
 */
export function proseOf(line) {
  return line
    .replace(/(`+)[\s\S]*?\1/g, " ")
    .replace(/\]\([^)]*\)/g, "] ")
    .replace(/<?https?:\/\/[^\s>)]+>?/g, " ");
}

/**
 * Findings for one Markdown text.
 *
 * @param {string} text
 * @param {RegExp} pattern From {@link releasePattern}.
 * @param {string} file Root-relative posix path, for the findings.
 * @returns {Finding[]}
 */
export function scanText(text, pattern, file) {
  const findings = [];
  let fence = null;
  text.split(/\r?\n/).forEach((line, index) => {
    const opener = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (opener && opener[1][0] === fence[0] && opener[1].length >= fence.length) fence = null;
      return;
    }
    if (opener) {
      fence = opener[1];
      return;
    }
    if (/^\s*cross-stack-standard v\S+\s*$/.test(line)) return;
    if (/\bversion-ok:\s*\S/.test(line)) return;
    const prose = proseOf(line);
    for (const match of prose.matchAll(pattern)) {
      // "since 0.2.0" and "0.2.0 and later" state when something arrived; they stay true.
      const before = prose.slice(0, match.index);
      const after = prose.slice(match.index + match[0].length);
      if (/\bsince\s+$/i.test(before) || /^\s+(?:and|or) later\b|^\s+onwards?\b/.test(after)) {
        continue;
      }
      findings.push({
        path: file,
        line: index + 1,
        version: match[1],
        message: `names release ${match[1]}; say "today", "yet" or "until its gate ships" instead, or add "version-ok: <reason>"`,
      });
    }
  });
  return findings;
}

/**
 * The Markdown files in scope, as sorted root-relative posix paths.
 *
 * @param {string} root
 * @returns {string[]}
 */
export function scannedFiles(root) {
  const files = new Set();
  const add = (relative) => {
    const posix = relative.split(path.sep).join("/").replace(/^\.\//, "");
    if (!posix.endsWith(".md")) return;
    if (EXCLUDES.some((exclude) => posix === exclude || posix.startsWith(exclude))) return;
    if (posix.split("/").some((part) => part === "node_modules" || part.startsWith("."))) return;
    files.add(posix);
  };
  for (const dir of SCAN_DIRS) {
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      add(path.relative(root, path.join(entry.parentPath, entry.name)));
    }
  }
  for (const dir of SCAN_FILES_IN) {
    let entries;
    try {
      entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    for (const entry of entries) if (entry.isFile()) add(path.join(dir, entry.name));
  }
  return [...files].sort();
}

/**
 * Runs the check against a repository.
 *
 * @param {string} root
 * @returns {{ ok: boolean, releases: string[], files: number, findings: Finding[] }}
 */
export function checkSkillText(root) {
  const versions = releases(root);
  const pattern = releasePattern(versions);
  const files = scannedFiles(root);
  const findings = [];
  if (pattern) {
    for (const file of files) {
      const text = fs.readFileSync(path.join(root, ...file.split("/")), "utf8");
      findings.push(...scanText(text, pattern, file));
    }
  }
  return { ok: findings.length === 0, releases: versions, files: files.length, findings };
}

/**
 * CLI entry point.
 *
 * @param {string[]} argv Arguments after the script path.
 * @param {{ stdout?: NodeJS.WritableStream, stderr?: NodeJS.WritableStream }} [io]
 * @returns {number} Exit code.
 */
export function main(argv, io = {}) {
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  let values;
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        root: { type: "string" },
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    }));
  } catch (error) {
    stderr.write(`${TOOL}: ${error.message}\n\n${HELP}`);
    return 2;
  }
  if (values.help) {
    stdout.write(HELP);
    return 0;
  }
  let report;
  try {
    report = checkSkillText(path.resolve(values.root ?? DEFAULT_ROOT));
  } catch (error) {
    stderr.write(`${TOOL}: internal error: ${error.stack ?? error.message}\n`);
    return 2;
  }
  if (values.json) {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    for (const f of report.findings) stdout.write(`${f.path}:${f.line} ${f.message}\n`);
    stdout.write(
      `${TOOL}: ${report.files} files, releases ${report.releases.join(", ") || "none"}; ${report.findings.length} finding(s)\n`,
    );
  }
  return report.ok ? 0 : 1;
}

if (isEntryPoint(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
