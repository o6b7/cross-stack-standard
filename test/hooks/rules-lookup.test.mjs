/**
 * The offline rule lookup (scripts/rules.mjs): the text and JSON output for gated, planned and
 * review-by-design rules, configurable keys, unknown IDs, and the CLI contract.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { describe, test } from "node:test";

import { importPlugin, PLUGIN_DIR, tempDir } from "./helpers/project.mjs";

const { formatRule, run } = await importPlugin("scripts/rules.mjs");
const CLI = path.join(PLUGIN_DIR, "scripts", "rules.mjs");

/**
 * A plugin directory with the given rule data.
 *
 * @param {import("node:test").TestContext} t
 * @param {{ rules?: object[], details?: object[] }} data
 * @returns {string}
 */
function pluginWith(t, { rules = [], details = [] }) {
  const root = tempDir(t, "rules-lookup-");
  fs.mkdirSync(path.join(root, "data"));
  fs.writeFileSync(path.join(root, "data", "rules.json"), JSON.stringify({ rules }));
  fs.writeFileSync(
    path.join(root, "data", "rule-details.json"),
    JSON.stringify({ rules: details }),
  );
  return root;
}

const PLANNED = {
  id: "BE-039",
  title: "Keep controllers under the configured line count",
  track: "laravel",
  tier: 2,
  invariant: null,
  module: null,
  enforcement: "REVIEW",
  gate: { kind: "pest", id: "[BE-039] controllers stay under the line limit" },
  defaultEnabled: true,
  profiles: null,
};
const PLANNED_DETAIL = {
  id: "BE-039",
  targetEnforcement: "FORCED",
  summary: "An architecture test fails when a controller reaches the configured line count.",
  adoption: "Allowlist: dated entries that only shrink.",
  evasions: [],
  configurable: [{ key: "rules.BE-039.maxLines", declared: false }],
  decision: { number: "0040", title: "Backend layering", url: "https://example.test/0040.md" },
  since: "0.1.0",
};

describe("formatRule", () => {
  test("a planned gate: label, target, summary, undeclared key with the default hint", () => {
    assert.equal(
      formatRule({ ...PLANNED, ...PLANNED_DETAIL }),
      [
        "BE-039 Keep controllers under the configured line count",
        "  Scope: track laravel, tier 2, module none, on by default; since 0.1.0",
        "  Label: REVIEW, target FORCED",
        "  Gate: planned: pest [BE-039] controllers stay under the line limit",
        "  Summary: An architecture test fails when a controller reaches the configured line count.",
        "  Adoption: Allowlist: dated entries that only shrink.",
        "  Configurable: rules.BE-039.maxLines (not in the manifest schema yet)",
        "    Until a key is in the schema, use the default the summary states; ask when it states none.",
        "  Decision: ADR 0040 Backend layering (https://example.test/0040.md)",
      ].join("\n"),
    );
  });

  test("a shipped gate with an invariant, profiles, evasions and declared keys only", () => {
    const text = formatRule({
      id: "PROC-022",
      title: "Pass the fast gate before an agent session ends",
      track: "shared",
      tier: 1,
      invariant: 7,
      module: null,
      enforcement: "GUARDED",
      gate: { kind: "hook", id: "Stop" },
      defaultEnabled: true,
      profiles: ["next"],
      targetEnforcement: "GUARDED",
      evasions: ["the gate is off", "a slow check fails open"],
      configurable: [{ key: "hooks.stop.enabled", declared: true }],
      decision: { number: "0020", title: null, url: null },
    });
    assert.match(
      text,
      /^ {2}Scope: track shared, tier 1 \(invariant 7\), module none, profiles next, on by default$/m,
    );
    assert.match(text, /^ {2}Label: GUARDED$/m);
    assert.match(text, /^ {2}Gate: shipped: hook Stop$/m);
    assert.match(text, /^ {2}Known evasions: the gate is off; a slow check fails open$/m);
    assert.match(text, /^ {2}Configurable: hooks\.stop\.enabled$/m);
    assert.doesNotMatch(text, /Until a key/);
    assert.match(text, /^ {2}Decision: ADR 0020$/m);
  });

  test("a shipped kit gate says that it runs only in a project that has it", () => {
    const text = formatRule({
      ...PLANNED,
      id: "BE-001",
      enforcement: "FORCED",
      gate: { kind: "pest", id: "[BE-001] every namespaced PHP file declares strict types" },
    });
    assert.match(
      text,
      /^ {2}Gate: shipped in the kit: pest \[BE-001\] every namespaced PHP file declares strict types; adopt installs it, and it runs only in a project that has it$/m,
    );
  });

  test("a review-by-design rule without details", () => {
    const text = formatRule({ ...PLANNED, id: "BE-030", gate: null, defaultEnabled: false });
    assert.match(text, /^ {2}Gate: none: checked in review by design$/m);
    assert.match(text, /off by default$/m);
    assert.doesNotMatch(text, /Summary|Configurable|Decision/);
  });
});

describe("run", () => {
  test("shows several rules, accepts lowercase and underscore IDs, and exits 1 on unknown IDs", (t) => {
    const pluginRoot = pluginWith(t, {
      rules: [PLANNED, { ...PLANNED, id: "BE-040", title: "Second", gate: null }],
      details: [PLANNED_DETAIL],
    });
    const ok = run(["show", "be-039", "BE_040"], { pluginRoot });
    assert.equal(ok.code, 0);
    assert.match(ok.out, /^BE-039 Keep controllers/m);
    assert.match(ok.out, /\n\nBE-040 Second\n/);
    const missing = run(["show", "BE-039", "XX-999"], { pluginRoot });
    assert.equal(missing.code, 1);
    assert.match(missing.out, /\n\nXX-999: not in the registry\n$/);
  });

  test("--json merges both data files and lists the missing IDs", (t) => {
    const pluginRoot = pluginWith(t, { rules: [PLANNED], details: [PLANNED_DETAIL] });
    const { code, out } = run(["show", "BE-039", "BE-999", "--json"], { pluginRoot });
    assert.equal(code, 1);
    assert.deepEqual(JSON.parse(out), {
      rules: [{ ...PLANNED, ...PLANNED_DETAIL }],
      missing: ["BE-999"],
    });
  });

  test("refuses a missing command or ID, an unknown option and unreadable data", (t) => {
    const pluginRoot = pluginWith(t, { rules: [PLANNED] });
    assert.throws(() => run([], { pluginRoot }), /name a rule/);
    assert.throws(() => run(["list"], { pluginRoot }), /name a rule/);
    assert.throws(() => run(["show"], { pluginRoot }), /name a rule/);
    assert.throws(() => run(["show", "BE-039", "--bogus"], { pluginRoot }), /Unknown option/);
    fs.rmSync(path.join(pluginRoot, "data", "rule-details.json"));
    assert.throws(
      () => run(["show", "BE-039"], { pluginRoot }),
      /cannot read data\/rule-details\.json: ENOENT/,
    );
    fs.writeFileSync(path.join(pluginRoot, "data", "rule-details.json"), "{}");
    assert.throws(() => run(["show", "BE-039"], { pluginRoot }), /holds no rules list/);
  });
});

describe("CLI", () => {
  const cli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });

  test("looks up a rule from the plugin's generated data", () => {
    const result = cli(["show", "PROC-022"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^PROC-022 Pass the fast gate before an agent session ends\n/);
    assert.match(result.stdout, /^ {2}Gate: shipped: hook Stop$/m);
    assert.match(result.stdout, /^ {2}Decision: ADR 0020 /m);
  });

  test("prints the default its summary states for a configured limit", () => {
    const result = cli(["show", "WEB-025"]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /by default 300 lines on web and 250 on mobile/);
    assert.match(result.stdout, /rules\.WEB-025\.maxLines \(not in the manifest schema yet\)/);
  });

  test("--help prints the usage and exits 0", () => {
    const result = cli(["--help"]);
    assert.equal(result.status, 0);
    assert.match(result.stdout, /^Usage: node rules\.mjs show <RULE-ID>\.\.\. \[--json\]\n/);
  });

  test("exits 2 with the usage on a usage error", () => {
    const result = cli(["show"]);
    assert.equal(result.status, 2);
    assert.match(result.stderr, /^rules: name a rule: show <RULE-ID>\nUsage: node rules\.mjs show/);
  });
});
