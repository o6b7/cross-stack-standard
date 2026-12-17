#!/usr/bin/env node
/**
 * check-decisions — keeps the decision records honest about which of their gates have shipped.
 *
 * A record's gate status is derived from the registry. Among the rules that cite the record and
 * target FORCED or GUARDED, it is `none` when there are none, `planned` when none of them is FORCED
 * or GUARDED yet, `shipped` when all of them are, and `partial` otherwise.
 *
 * Checks, for every record `docs/decisions/NNNN-*.md`:
 *  1. gates — the front matter carries `gates:` and it equals the derived status, so the pull
 *     request that promotes a record's rules also updates the record;
 *  2. gates-note — the Confirmation section of a `planned` or `partial` record opens with the note
 *     `> **Gates: planned.**` (or `partial`), so a FORCED or GUARDED label in it reads as a target;
 *     a `shipped` or `none` record carries no such note;
 *  3. index — `docs/decisions/README.md` lists every record once, linked to its file, with Status
 *     and Gates columns that mirror the front matter, and its count line matches the records.
 *
 * Exit codes: 0 clean, 1 findings, 2 usage or internal error.
 */
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { isEntryPoint } from "./lib/entry.mjs";
import {
  DECISIONS_DIR,
  GATED_LEVELS,
  RegistryError,
  decisionStatus,
  effectiveTarget,
  isGated,
  listDecisionRecords,
  loadRegistry,
  repoRootFrom,
} from "./lib/registry.mjs";

const TOOL = "check-decisions";

/** Gate statuses a record can carry, in display order. */
export const GATE_STATUSES = Object.freeze(["shipped", "partial", "planned", "none"]);

/** Gate statuses whose Confirmation section must open with the gates note. */
export const NOTED_STATUSES = Object.freeze(["planned", "partial"]);

/** Record statuses in the order the index's count line names them. */
const STATUS_ORDER = Object.freeze([
  "accepted",
  "proposed",
  "superseded",
  "rejected",
  "deprecated",
]);

const INDEX_PATH = `${DECISIONS_DIR}/README.md`;

const HELP = `Usage: node scripts/check-decisions.mjs [--root <dir>] [--json]

Checks that every decision record's front matter states its gate status (shipped, partial,
planned or none) as derived from registry/rules.json, that the Confirmation section of a planned or
partial record opens with the gates note, and that docs/decisions/README.md mirrors the records.

Exit codes: 0 clean, 1 findings, 2 usage or internal error.
`;

/**
 * @typedef {object} Finding
 * @property {string} id Check name (gates, gates-note, index).
 * @property {string} path Root-relative posix path.
 * @property {number} line 1-based line.
 * @property {string} message
 */

/**
 * A front-matter field of a decision record, lowercased; `null` when it has none.
 *
 * @param {string} text Record contents.
 * @param {string} field
 * @returns {string | null}
 */
export function frontMatterField(text, field) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!front) return null;
  const match = new RegExp(`^${field}\\s*:\\s*["']?([^"'\\r\\n]+?)["']?\\s*$`, "m").exec(front[1]);
  return match ? match[1].trim().toLowerCase() : null;
}

/**
 * The gate status a record must carry, from the rules that cite it.
 *
 * @param {object[]} rules Registry rules citing the record.
 * @returns {{ status: string, targeted: number, shipped: number }}
 */
export function deriveGates(rules) {
  const targeted = rules.filter((rule) => GATED_LEVELS.includes(effectiveTarget(rule)));
  const shipped = targeted.filter((rule) => isGated(rule)).length;
  let status = "partial";
  if (targeted.length === 0) status = "none";
  else if (shipped === 0) status = "planned";
  else if (shipped === targeted.length) status = "shipped";
  return { status, targeted: targeted.length, shipped };
}

/**
 * The gates note that opens a record's Confirmation section, if any.
 *
 * @param {string[]} lines Record lines.
 * @returns {{ heading: number, note: string | null, line: number } | null} `null` when the record
 *   has no Confirmation section; `note` is the status the note names.
 */
export function confirmationNote(lines) {
  const heading = lines.findIndex((line) => /^#{2,3} Confirmation\s*$/.test(line));
  if (heading === -1) return null;
  let index = heading + 1;
  while (index < lines.length && lines[index].trim() === "") index += 1;
  const match = /^> \*\*Gates: ([a-z]+)\.\*\*/.exec(lines[index] ?? "");
  return { heading: heading + 1, note: match ? match[1] : null, line: index + 1 };
}

/**
 * Splits a Markdown table row into trimmed cells (escaped pipes stay in their cell).
 *
 * @param {string} line
 * @returns {string[]}
 */
function tableCells(line) {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());
}

/**
 * Plain text of a table cell: links reduced to their text, lowercased.
 *
 * @param {string} cell
 * @returns {string}
 */
function plainCell(cell) {
  return cell
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .trim()
    .toLowerCase();
}

/**
 * The count line the index must carry, from the records' statuses and gate statuses.
 *
 * @param {{ status: string | null, gates: string }[]} records
 * @returns {string}
 */
export function countLine(records) {
  const byStatus = new Map();
  const byGates = new Map();
  for (const record of records) {
    const kind = STATUS_ORDER.find((word) => record.status?.startsWith(word)) ?? "unknown";
    byStatus.set(kind, (byStatus.get(kind) ?? 0) + 1);
    byGates.set(record.gates, (byGates.get(record.gates) ?? 0) + 1);
  }
  const statuses = [...STATUS_ORDER, "unknown"]
    .filter((kind) => byStatus.has(kind))
    .map((kind) => `${byStatus.get(kind)} ${kind}`);
  const gates = GATE_STATUSES.filter((kind) => byGates.has(kind)).map(
    (kind) => `${byGates.get(kind)} ${kind}`,
  );
  return `${records.length} records: ${statuses.join(", ")}. Gates: ${gates.join(", ")}.`;
}

/**
 * Runs every check against a repository.
 *
 * @param {string} root Repository root.
 * @returns {{ ok: boolean, records: { number: string, path: string, status: string | null, gates: string }[], findings: Finding[] }}
 * @throws {RegistryError} When the registry cannot be read.
 */
export function checkDecisions(root) {
  const { rules } = loadRegistry(root);
  const listing = listDecisionRecords(root);
  /** @type {Finding[]} */
  const findings = [];
  const citing = new Map();
  for (const rule of rules) {
    if (!rule || typeof rule.decision !== "string") continue;
    const list = citing.get(rule.decision) ?? [];
    list.push(rule);
    citing.set(rule.decision, list);
  }

  const records = [];
  for (const [number, files] of [...listing.records].sort(([a], [b]) => (a < b ? -1 : 1))) {
    // An ambiguous number is reported by check-registry; check the first file only.
    const file = files[0];
    const text = fs.readFileSync(path.join(root, ...file.split("/")), "utf8");
    const lines = text.split(/\r?\n/);
    const derived = deriveGates(citing.get(number) ?? []);
    const stated = frontMatterField(text, "gates");
    const status = decisionStatus(text);
    records.push({ number, path: file, status, gates: derived.status });
    const counts = `${derived.shipped} of the ${derived.targeted} rules citing it that target FORCED or GUARDED have shipped`;
    if (stated === null) {
      findings.push({
        id: "gates",
        path: file,
        line: 1,
        message: `front matter has no gates field; add "gates: ${derived.status}" (${counts})`,
      });
    } else if (stated !== derived.status) {
      findings.push({
        id: "gates",
        path: file,
        line: Math.max(1, lines.findIndex((line) => /^gates\s*:/.test(line)) + 1),
        message: `front matter says "gates: ${stated}", but ${counts}; set it to ${derived.status}`,
      });
    }
    const note = confirmationNote(lines);
    if (note === null) {
      findings.push({
        id: "gates-note",
        path: file,
        line: 1,
        message: "the record has no Confirmation section",
      });
    } else if (NOTED_STATUSES.includes(derived.status) && note.note !== derived.status) {
      findings.push({
        id: "gates-note",
        path: file,
        line: note.note === null ? note.heading : note.line,
        message: `the Confirmation section must open with "> **Gates: ${derived.status}.**" and say that its FORCED and GUARDED labels are targets`,
      });
    } else if (!NOTED_STATUSES.includes(derived.status) && note.note !== null) {
      findings.push({
        id: "gates-note",
        path: file,
        line: note.line,
        message: `the record's gates are ${derived.status}; remove the "Gates: ${note.note}" note`,
      });
    }
  }

  findings.push(...indexFindings(root, records));
  return { ok: findings.length === 0, records, findings };
}

/**
 * Findings for the hand-maintained index, `docs/decisions/README.md`.
 *
 * @param {string} root
 * @param {{ number: string, path: string, status: string | null, gates: string }[]} records
 * @returns {Finding[]}
 */
function indexFindings(root, records) {
  let text;
  try {
    text = fs.readFileSync(path.join(root, ...INDEX_PATH.split("/")), "utf8");
  } catch (error) {
    if (error.code === "ENOENT" && records.length === 0) return [];
    return [
      {
        id: "index",
        path: INDEX_PATH,
        line: 1,
        message: `cannot read the index: ${error.code ?? error.message}`,
      },
    ];
  }
  const findings = [];
  const byNumber = new Map(records.map((record) => [record.number, record]));
  const seen = new Map();
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    const link = /^\|\s*\[(\d{4})\]\(([^)]+)\)/.exec(line);
    if (!link) return;
    const at = { id: "index", path: INDEX_PATH, line: index + 1 };
    const [, number, target] = link;
    if (seen.has(number)) {
      findings.push({
        ...at,
        message: `${number} is listed again (first at line ${seen.get(number)})`,
      });
      return;
    }
    seen.set(number, index + 1);
    const record = byNumber.get(number);
    if (!record) {
      findings.push({ ...at, message: `${number} has no record in ${DECISIONS_DIR}/` });
      return;
    }
    const file = record.path.slice(DECISIONS_DIR.length + 1);
    if (target !== file) {
      findings.push({ ...at, message: `${number} links ${target}; the record is ${file}` });
    }
    const cells = tableCells(line);
    if (cells.length < 4) {
      findings.push({
        ...at,
        message: `${number}'s row needs Number, Title, Status and Gates cells`,
      });
      return;
    }
    const [, , statusCell, gatesCell] = cells;
    // The cell may annotate the status after a comma ("Accepted, extended by 0108").
    if (plainCell(statusCell).split(",")[0].trim() !== plainCell(record.status ?? "")) {
      findings.push({
        ...at,
        message: `${number}'s Status cell says "${statusCell}"; the record's status is "${record.status}"`,
      });
    }
    if (plainCell(gatesCell) !== record.gates) {
      findings.push({
        ...at,
        message: `${number}'s Gates cell says "${gatesCell}"; the record's gates are ${record.gates}`,
      });
    }
  });
  for (const record of records) {
    if (!seen.has(record.number)) {
      findings.push({
        id: "index",
        path: INDEX_PATH,
        line: 1,
        message: `${record.number} (${record.path}) is not listed`,
      });
    }
  }
  const expected = countLine(records);
  const countAt = lines.findIndex((line) => /^\d+ records: /.test(line));
  if (countAt === -1) {
    findings.push({
      id: "index",
      path: INDEX_PATH,
      line: 1,
      message: `the count line is missing; add "${expected}"`,
    });
  } else if (lines[countAt].trim() !== expected) {
    findings.push({
      id: "index",
      path: INDEX_PATH,
      line: countAt + 1,
      message: `the count line should read "${expected}"`,
    });
  }
  return findings;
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
  const root = values.root ? path.resolve(values.root) : repoRootFrom(import.meta.url, 1);
  let report;
  try {
    report = checkDecisions(root);
  } catch (error) {
    const message =
      error instanceof RegistryError
        ? error.message
        : `internal error: ${error.stack ?? error.message}`;
    stderr.write(`${TOOL}: ${message}\n`);
    return 2;
  }
  if (values.json) {
    stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    for (const f of report.findings) stdout.write(`${f.id} ${f.path}:${f.line} ${f.message}\n`);
    const tally = GATE_STATUSES.map(
      (kind) => `${report.records.filter((record) => record.gates === kind).length} ${kind}`,
    ).join(", ");
    stdout.write(
      `${TOOL}: ${report.records.length} records (gates: ${tally}); ${report.findings.length} problem(s)\n`,
    );
  }
  return report.ok ? 0 : 1;
}

if (isEntryPoint(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
