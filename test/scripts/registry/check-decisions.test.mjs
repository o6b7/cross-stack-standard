/**
 * scripts/check-decisions.mjs: the derived gate status, the Confirmation note, the index and the
 * command line, on temporary repositories and on this repository.
 */

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  checkDecisions,
  confirmationNote,
  countLine,
  deriveGates,
  frontMatterField,
} from "../../../scripts/check-decisions.mjs";
import { REPO_ROOT, forcedRule, makeRepo, reviewRule, runScript } from "./helpers.mjs";

const SCRIPT = "scripts/check-decisions.mjs";

const NOTES = {
  planned: "> **Gates: planned.** The labels below are targets.",
  partial: "> **Gates: partial.** Some labels below are targets.",
};

/** @type {import("./helpers.mjs").TempRepo} */
let repo;

beforeEach(() => {
  repo = makeRepo({ schema: false });
});

afterEach(() => {
  repo.cleanup();
});

/**
 * Writes a decision record.
 *
 * @param {string} number
 * @param {{ status?: string, gates?: string | null, note?: string | null }} [options]
 */
function record(number, { status = "accepted", gates = "none", note = null } = {}) {
  const front = [`status: ${status}`, ...(gates === null ? [] : [`gates: ${gates}`])];
  repo.write(
    `docs/decisions/${number}-sample.md`,
    [
      "---",
      ...front,
      "date: 2026-01-01",
      "---",
      "",
      "# Sample",
      "",
      "### Confirmation",
      "",
      ...(note ? [note, ""] : []),
      "A test fails the violation: FORCED.",
      "",
    ].join("\n"),
  );
}

/**
 * Writes the index with one row per entry and the count line given (or the right one).
 *
 * @param {[string, string, string][]} rows Number, Status cell and Gates cell.
 * @param {string} [count]
 */
function index(rows, count) {
  repo.write(
    "docs/decisions/README.md",
    [
      "# Decision records",
      "",
      count ?? "",
      "",
      "| Number | Title | Status | Gates |",
      "| --- | --- | --- | --- |",
      ...rows.map(
        ([number, status, gates]) =>
          `| [${number}](${number}-sample.md) | Sample | ${status} | ${gates} |`,
      ),
      "",
    ].join("\n"),
  );
}

/**
 * Messages of a report, as `<check> <message>`.
 *
 * @param {{ findings: { id: string, message: string }[] }} report
 * @returns {string[]}
 */
function messages(report) {
  return report.findings.map((finding) => `${finding.id} ${finding.message}`);
}

describe("deriveGates", () => {
  it("is none when no rule citing the record targets a gate", () => {
    assert.deepEqual(deriveGates([]), { status: "none", targeted: 0, shipped: 0 });
    assert.equal(deriveGates([reviewRule()]).status, "none");
    assert.equal(deriveGates([reviewRule({ targetEnforcement: "REVIEW" })]).status, "none");
  });

  it("is planned, partial or shipped by how many targeted rules are gated", () => {
    const planned = reviewRule({ targetEnforcement: "FORCED" });
    const shipped = forcedRule();
    assert.equal(deriveGates([planned, reviewRule()]).status, "planned");
    assert.deepEqual(deriveGates([planned, shipped]), {
      status: "partial",
      targeted: 2,
      shipped: 1,
    });
    assert.equal(deriveGates([shipped, reviewRule()]).status, "shipped");
  });

  it("counts a GUARDED rule that targets FORCED as shipped", () => {
    const rule = forcedRule({ enforcement: "GUARDED", targetEnforcement: "FORCED" });
    assert.equal(deriveGates([rule]).status, "shipped");
  });
});

describe("record parsing", () => {
  it("reads a front-matter field, lowercased, and null without one", () => {
    const text = "---\nstatus: Accepted\ngates: 'Planned'\n---\n# Title\n";
    assert.equal(frontMatterField(text, "gates"), "planned");
    assert.equal(frontMatterField(text, "status"), "accepted");
    assert.equal(frontMatterField(text, "date"), null);
    assert.equal(frontMatterField("# No front matter\ngates: planned\n", "gates"), null);
  });

  it("finds the note that opens the Confirmation section", () => {
    const lines = ["# T", "", "### Confirmation", "", "> **Gates: planned.** Targets.", "Text"];
    assert.deepEqual(confirmationNote(lines), { heading: 3, note: "planned", line: 5 });
    assert.deepEqual(confirmationNote(["## Confirmation", "Text"]), {
      heading: 1,
      note: null,
      line: 2,
    });
    assert.equal(confirmationNote(["# T", "No section"]), null);
  });

  it("builds the count line from statuses and gates", () => {
    const line = countLine([
      { status: "accepted", gates: "planned" },
      { status: "accepted", gates: "shipped" },
      { status: "superseded by 0002", gates: "none" },
      { status: "proposed", gates: "planned" },
    ]);
    assert.equal(
      line,
      "4 records: 2 accepted, 1 proposed, 1 superseded. Gates: 1 shipped, 2 planned, 1 none.",
    );
  });
});

describe("checkDecisions", () => {
  it("passes records and an index that match the registry", () => {
    repo.registry([
      forcedRule({ decision: "0001" }),
      reviewRule({ id: "PROC-103", decision: "0002", targetEnforcement: "GUARDED" }),
      reviewRule({ id: "PROC-104", decision: "0003" }),
      forcedRule({ id: "PROC-105", decision: "0004", gate: { kind: "script", id: "check-two" } }),
      reviewRule({ id: "PROC-106", decision: "0004", targetEnforcement: "FORCED" }),
    ]);
    record("0001", { gates: "shipped" });
    record("0002", { gates: "planned", note: NOTES.planned });
    record("0003", { status: "superseded by 0001" });
    record("0004", { gates: "partial", note: NOTES.partial });
    index(
      [
        ["0001", "Accepted", "Shipped"],
        ["0002", "Accepted, extended by [0004](0004-sample.md)", "Planned"],
        ["0003", "Superseded by [0001](0001-sample.md)", "None"],
        ["0004", "Accepted", "Partial"],
      ],
      "4 records: 3 accepted, 1 superseded. Gates: 1 shipped, 1 partial, 1 planned, 1 none.",
    );
    const report = checkDecisions(repo.root);
    assert.deepEqual(messages(report), []);
    assert.equal(report.ok, true);
    assert.deepEqual(
      report.records.map((r) => [r.number, r.gates]),
      [
        ["0001", "shipped"],
        ["0002", "planned"],
        ["0003", "none"],
        ["0004", "partial"],
      ],
    );
  });

  it("fails a missing or stale gates field and names the derived value", () => {
    repo.registry([
      forcedRule({ decision: "0001" }),
      forcedRule({ id: "PROC-103", decision: "0002", gate: { kind: "script", id: "check-two" } }),
    ]);
    record("0001", { gates: null });
    record("0002", { gates: "planned", note: NOTES.planned });
    index(
      [
        ["0001", "Accepted", "Shipped"],
        ["0002", "Accepted", "Shipped"],
      ],
      "2 records: 2 accepted. Gates: 2 shipped.",
    );
    assert.deepEqual(messages(checkDecisions(repo.root)), [
      'gates front matter has no gates field; add "gates: shipped" (1 of the 1 rules citing it that target FORCED or GUARDED have shipped)',
      'gates front matter says "gates: planned", but 1 of the 1 rules citing it that target FORCED or GUARDED have shipped; set it to shipped',
      'gates-note the record\'s gates are shipped; remove the "Gates: planned" note',
    ]);
  });

  it("requires the note on a planned or partial record, naming its status", () => {
    repo.registry([
      reviewRule({ decision: "0001", targetEnforcement: "FORCED" }),
      reviewRule({ id: "PROC-103", decision: "0002", targetEnforcement: "FORCED" }),
    ]);
    record("0001", { gates: "planned" });
    record("0002", { gates: "planned", note: NOTES.partial });
    index(
      [
        ["0001", "Accepted", "Planned"],
        ["0002", "Accepted", "Planned"],
      ],
      "2 records: 2 accepted. Gates: 2 planned.",
    );
    const report = checkDecisions(repo.root);
    assert.deepEqual(
      report.findings.map((f) => [f.path, f.line, f.id]),
      [
        ["docs/decisions/0001-sample.md", 9, "gates-note"],
        ["docs/decisions/0002-sample.md", 11, "gates-note"],
      ],
    );
    assert.match(report.findings[0].message, /must open with "> \*\*Gates: planned\.\*\*"/);
  });

  it("fails a record without a Confirmation section", () => {
    repo.registry([reviewRule({ decision: "0001" })]);
    repo.write("docs/decisions/0001-sample.md", "---\nstatus: accepted\ngates: none\n---\n# T\n");
    index([["0001", "Accepted", "None"]], "1 records: 1 accepted. Gates: 1 none.");
    assert.deepEqual(messages(checkDecisions(repo.root)), [
      "gates-note the record has no Confirmation section",
    ]);
  });

  it("checks every index row against the records", () => {
    repo.registry([
      reviewRule({ decision: "0001" }),
      reviewRule({ id: "PROC-103", decision: "0002" }),
    ]);
    record("0001");
    record("0002", { status: "proposed" });
    record("0003");
    repo.write(
      "docs/decisions/README.md",
      [
        "3 records: 3 accepted. Gates: 3 none.",
        "",
        "| Number | Title | Status | Gates |",
        "| --- | --- | --- | --- |",
        "| [0001](0001-old-name.md) | Sample | Accepted | Planned |",
        "| [0002](0002-sample.md) | Sample | Accepted | None |",
        "| [0002](0002-sample.md) | Sample | Proposed | None |",
        "| [0009](0009-sample.md) | Sample | Accepted | None |",
        "| [0003](0003-sample.md) | Sample | Accepted |",
        "",
      ].join("\n"),
    );
    assert.deepEqual(messages(checkDecisions(repo.root)), [
      "index 0001 links 0001-old-name.md; the record is 0001-sample.md",
      `index 0001's Gates cell says "Planned"; the record's gates are none`,
      `index 0002's Status cell says "Accepted"; the record's status is "proposed"`,
      "index 0002 is listed again (first at line 6)",
      "index 0009 has no record in docs/decisions/",
      "index 0003's row needs Number, Title, Status and Gates cells",
      'index the count line should read "3 records: 2 accepted, 1 proposed. Gates: 3 none."',
    ]);
  });

  it("fails an unlisted record and a missing count line", () => {
    repo.registry([]);
    record("0001");
    index([]);
    assert.deepEqual(messages(checkDecisions(repo.root)), [
      "index 0001 (docs/decisions/0001-sample.md) is not listed",
      'index the count line is missing; add "1 records: 1 accepted. Gates: 1 none."',
    ]);
  });

  it("fails records without an index", () => {
    repo.registry([]);
    record("0001");
    assert.deepEqual(messages(checkDecisions(repo.root)), ["index cannot read the index: ENOENT"]);
  });

  it("passes a repository with no records and no index", () => {
    repo.registry([]);
    assert.deepEqual(checkDecisions(repo.root), { ok: true, records: [], findings: [] });
  });
});

describe("check-decisions command", () => {
  it("prints findings and a summary, and exits 1 on a finding", () => {
    repo.registry([reviewRule({ decision: "0001", targetEnforcement: "FORCED" })]);
    record("0001", { gates: "none" });
    index([["0001", "Accepted", "None"]], "1 records: 1 accepted. Gates: 1 planned.");
    const result = runScript(SCRIPT, ["--root", repo.root]);
    assert.equal(result.status, 1, result.stderr);
    const lines = result.stdout.trim().split("\n");
    assert.match(
      lines[0],
      /^gates docs\/decisions\/0001-sample\.md:3 front matter says "gates: none"/,
    );
    assert.equal(
      lines.at(-1),
      "check-decisions: 1 records (gates: 0 shipped, 0 partial, 1 planned, 0 none); 3 problem(s)",
    );
  });

  it("prints a JSON report and exits 0 when clean", () => {
    repo.registry([reviewRule({ decision: "0001" })]);
    record("0001");
    index([["0001", "Accepted", "None"]], "1 records: 1 accepted. Gates: 1 none.");
    const result = runScript(SCRIPT, ["--root", repo.root, "--json"]);
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.deepEqual(report.findings, []);
  });

  it("exits 2 on an unreadable registry or an unknown option, and 0 for --help", () => {
    repo.write("registry/rules.json", "{ not json");
    const broken = runScript(SCRIPT, ["--root", repo.root]);
    assert.equal(broken.status, 2);
    assert.match(broken.stderr, /^check-decisions: registry\/rules\.json is not valid JSON/);
    assert.equal(runScript(SCRIPT, ["--bogus"]).status, 2);
    const help = runScript(SCRIPT, ["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /^Usage: node scripts\/check-decisions\.mjs/);
  });

  it("passes on this repository", () => {
    const result = runScript(SCRIPT, ["--root", REPO_ROOT]);
    assert.equal(result.status, 0, result.stdout);
  });
});
