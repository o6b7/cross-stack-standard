#!/usr/bin/env node
/**
 * rules: the offline rule lookup the skills run. It prints what the plugin's generated rule data
 * holds for each rule ID: title, scope, label and target, gate, summary, adoption, known evasions,
 * configurable keys (and whether the manifest can set them yet) and the decision record. Node.js
 * built-ins only; reads the plugin's data directory and nothing else; never touches the network.
 *
 *   show <ID>...   the details of each rule
 *
 * Options: --json, --help.
 *
 * Exit codes: 0 done, 1 an ID is not in the registry, 2 usage error or unreadable rule data.
 *
 * @module plugins/cross-stack-standard/scripts/rules
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const USAGE = `Usage: node rules.mjs show <RULE-ID>... [--json]
Prints each rule's scope, label, gate, summary, adoption note, known evasions, configurable keys
and decision record from the plugin's generated rule data. Exit codes: 0 done, 1 an ID is not in
the registry, 2 usage error or unreadable rule data.`;

class UsageError extends Error {}

/**
 * Reads one of the plugin's generated data files.
 *
 * @param {string} pluginRoot
 * @param {string} name
 * @returns {object[]} Its `rules` list.
 * @throws {UsageError} When the file is missing or not rule data.
 */
function readRules(pluginRoot, name) {
  const file = path.join(pluginRoot, "data", name);
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (error) {
    throw new UsageError(`cannot read data/${name}: ${error.code ?? error.message}`);
  }
  if (!Array.isArray(data?.rules)) throw new UsageError(`data/${name} holds no rules list`);
  return data.rules;
}

/**
 * One rule merged from data/rules.json and data/rule-details.json.
 *
 * @param {object} rule
 * @param {object | undefined} detail
 * @returns {object}
 */
function merge(rule, detail) {
  return { ...rule, ...(detail ?? {}), id: rule.id };
}

/**
 * The plain-text block for one rule.
 *
 * @param {object} rule Merged rule.
 * @returns {string}
 */
export function formatRule(rule) {
  const scope = [
    `track ${rule.track}`,
    `tier ${rule.tier}${rule.invariant ? ` (invariant ${rule.invariant})` : ""}`,
    `module ${rule.module ?? "none"}`,
    ...(rule.profiles ? [`profiles ${rule.profiles.join(", ")}`] : []),
    rule.defaultEnabled ? "on by default" : "off by default",
  ];
  const target = rule.targetEnforcement ?? rule.enforcement;
  let gate;
  if (!rule.gate) gate = "none: checked in review by design";
  else {
    const name = `${rule.gate.kind} ${rule.gate.id}`;
    // A hook runs wherever the plugin is enabled; any other gate only once the project has it.
    if (rule.enforcement === "REVIEW") gate = `planned: ${name}`;
    else if (rule.gate.kind === "hook") gate = `shipped: ${name}`;
    else
      gate = `shipped in the kit: ${name}; adopt installs it, and it runs only in a project that has it`;
  }
  const lines = [
    `${rule.id} ${rule.title}`,
    `  Scope: ${scope.join(", ")}${rule.since ? `; since ${rule.since}` : ""}`,
    `  Label: ${rule.enforcement}${target === rule.enforcement ? "" : `, target ${target}`}`,
    `  Gate: ${gate}`,
  ];
  if (rule.summary) lines.push(`  Summary: ${rule.summary}`);
  if (rule.adoption) lines.push(`  Adoption: ${rule.adoption}`);
  if (rule.evasions?.length) lines.push(`  Known evasions: ${rule.evasions.join("; ")}`);
  if (rule.configurable?.length) {
    const keys = rule.configurable.map(({ key, declared }) =>
      declared ? key : `${key} (not in the manifest schema yet)`,
    );
    lines.push(`  Configurable: ${keys.join(", ")}`);
    if (rule.configurable.some(({ declared }) => !declared)) {
      lines.push(
        "    Until a key is in the schema, use the default the summary states; ask when it states none.",
      );
    }
  }
  if (rule.decision) {
    const title = rule.decision.title ? ` ${rule.decision.title}` : "";
    const url = rule.decision.url ? ` (${rule.decision.url})` : "";
    lines.push(`  Decision: ADR ${rule.decision.number}${title}${url}`);
  }
  return lines.join("\n");
}

/**
 * Runs the command line.
 *
 * @param {string[]} argv
 * @param {{ pluginRoot?: string }} [options]
 * @returns {{ code: number, out: string }}
 * @throws {UsageError}
 */
export function run(argv, { pluginRoot = PLUGIN_ROOT } = {}) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: "boolean", default: false },
        help: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  if (parsed.values.help) return { code: 0, out: `${USAGE}\n` };
  const [command, ...ids] = parsed.positionals;
  if (command !== "show" || ids.length === 0) throw new UsageError("name a rule: show <RULE-ID>");
  const rules = new Map(readRules(pluginRoot, "rules.json").map((rule) => [rule.id, rule]));
  const details = new Map(readRules(pluginRoot, "rule-details.json").map((d) => [d.id, d]));
  const found = [];
  const missing = [];
  for (const raw of ids) {
    const id = raw.toUpperCase().replace("_", "-");
    const rule = rules.get(id);
    if (rule) found.push(merge(rule, details.get(id)));
    else missing.push(raw);
  }
  const code = missing.length > 0 ? 1 : 0;
  if (parsed.values.json) {
    return { code, out: `${JSON.stringify({ rules: found, missing }, null, 2)}\n` };
  }
  const blocks = found.map(formatRule);
  for (const id of missing) blocks.push(`${id}: not in the registry`);
  return { code, out: `${blocks.join("\n\n")}\n` };
}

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
    const { code, out } = run(process.argv.slice(2));
    process.stdout.write(out);
    process.exitCode = code;
  } catch (error) {
    if (error instanceof UsageError) {
      process.stderr.write(`rules: ${error.message}\n${USAGE}\n`);
      process.exitCode = 2;
    } else {
      throw error;
    }
  }
}
