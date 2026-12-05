#!/usr/bin/env node
/**
 * kit: installs the kit's files into an adopted project (ADR 0023), for the adopt, upgrade and
 * doctor skills. Node.js built-ins only; it reads the plugin's templates and the project, writes
 * only inside the project, never touches the network and never starts a package manager. The
 * commands it prints under "next" are run by the skill, after the user's yes.
 *
 *   plan     what `apply` would do, without writing
 *   apply    copies the kit's own files, writes the configuration the project lacks, merges the
 *            Composer scripts, the gate package's path repository and the PHPUnit settings, and
 *            records the installed files in .cross-stack/kit-files.json
 *   status   which gated rules have their gate in this project, and which kit files are missing,
 *            outdated or edited; exit 1 when a gate or a kit file is missing or outdated
 *   allowlist  an existing project's first allowlist entries, from the findings its gates
 *            recorded (--findings <file>). Without --rule it prints how many findings each rule
 *            has and writes nothing; with --rule <IDs>, --owner and --expires it shows the
 *            entries it would add, and with --write it adds them
 *
 * Options: --root <dir> (the project root, default the working directory), --existing (a project
 * with code of its own: PHPStan starts at level 6 with a baseline, and Pint does not rewrite
 * every file), --replace <paths> (kit files to take although the project's differ),
 * --replace-script <names> (Composer scripts to take although the project's differ),
 * --app-templates (also copy the kit's application templates, where missing), --json. For
 * allowlist: --findings <file>, --rule <IDs>, --owner <who>, --expires <YYYY-MM-DD>,
 * --reason <text>, --write.
 *
 * Exit codes: 0 done, 1 `status` found a gap, 2 usage error or a project the kit cannot read.
 *
 * @module plugins/cross-stack-standard/scripts/kit
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import {
  KitError,
  applyAllowlists,
  applyKit,
  kitStatus,
  planAllowlists,
  planKit,
} from "./lib/kit.mjs";

const PLUGIN_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGE_PREFIX = ".cross-stack/vendor/laravel/";

const USAGE = `Usage: node kit.mjs <plan|apply|status|allowlist> [options]
  plan|apply [--existing] [--replace <paths>] [--replace-script <names>] [--app-templates]
  allowlist --findings <file> [--rule <IDs> --owner <who> --expires <YYYY-MM-DD> [--reason <text>] [--write]]
Options: --root <dir>  --json`;

class UsageError extends Error {}

function list(value) {
  return typeof value === "string"
    ? value
        .split(",")
        .map((entry) => entry.trim())
        .filter(Boolean)
    : [];
}

/** The verb shown for each action state; the writing ones differ between plan and apply. */
const LABELS = Object.freeze({
  create: ["create ", "created"],
  update: ["update ", "updated"],
  replace: ["replace", "replaced"],
  merge: ["merge  ", "merged "],
  remove: ["remove ", "removed"],
  current: ["current", "current"],
  edited: ["edited ", "edited "],
  keep: ["keep   ", "keep   "],
});

function formatPlan(plan, applied) {
  const lines = [`cross-stack-standard ${plan.version} kit, ${applied ? "applied" : "plan"}`];
  const quiet = plan.actions.filter((action) => action.state === "current").length;
  // The gate package is one unit: a line for each state its files are in, not one for each file.
  const packaged = new Map();
  for (const action of plan.actions) {
    if (action.state === "current") continue;
    const label = LABELS[action.state][applied ? 1 : 0];
    if (action.path.startsWith(PACKAGE_PREFIX) && !action.detail?.includes("kept")) {
      if (!packaged.has(label)) {
        packaged.set(label, { at: lines.length, count: 0 });
        lines.push("");
      }
      packaged.get(label).count += 1;
      continue;
    }
    lines.push(`${label} ${action.path}${action.detail ? `: ${action.detail}` : ""}`);
  }
  for (const [label, { at, count }] of packaged) {
    lines[at] =
      `${label} ${PACKAGE_PREFIX} (the gate package, ${count} file${count === 1 ? "" : "s"})`;
  }
  if (quiet > 0)
    lines.push(`current ${quiet} file${quiet === 1 ? "" : "s"} already as the kit has them`);
  for (const decision of plan.decisions) lines.push(`decide  ${decision}`);
  for (const need of plan.needs) lines.push(`need    ${need}`);
  for (const note of plan.notes) lines.push(`note    ${note}`);
  for (const command of plan.next) lines.push(`next    ${command}`);
  return `${lines.join("\n")}\n`;
}

function publicPlan(plan) {
  return {
    version: plan.version,
    mode: plan.mode,
    tracks: plan.tracks,
    apps: plan.apps,
    actions: plan.actions.map(({ type, path: file, state, detail }) => ({
      type,
      path: file,
      state,
      ...(detail ? { detail } : {}),
    })),
    decisions: plan.decisions,
    needs: plan.needs,
    notes: plan.notes,
    next: plan.next,
  };
}

/**
 * Runs one command. Returns the exit code and the text to print; throws UsageError.
 *
 * @param {string[]} argv
 * @param {{ cwd?: string, pluginRoot?: string }} [context]
 * @returns {{ code: number, out: string }}
 */
export function run(argv, { cwd = process.cwd(), pluginRoot = PLUGIN_ROOT } = {}) {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        root: { type: "string" },
        json: { type: "boolean", default: false },
        existing: { type: "boolean", default: false },
        replace: { type: "string" },
        "replace-script": { type: "string" },
        "app-templates": { type: "boolean", default: false },
        findings: { type: "string" },
        rule: { type: "string" },
        owner: { type: "string" },
        expires: { type: "string" },
        reason: { type: "string" },
        write: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;
  if (rest.length > 0) throw new UsageError(`unexpected argument "${rest[0]}"`);
  const root = path.resolve(cwd, values.root ?? ".");
  const emit = (data, text) => (values.json ? `${JSON.stringify(data, null, 2)}\n` : text);

  try {
    switch (command) {
      case "plan":
      case "apply": {
        const plan = planKit({
          pluginRoot,
          root,
          mode: values.existing ? "existing" : "new",
          replace: list(values.replace),
          replaceScripts: list(values["replace-script"]),
          appTemplates: values["app-templates"],
        });
        const applied = command === "apply";
        if (applied) applyKit(plan);
        return { code: 0, out: emit({ applied, ...publicPlan(plan) }, formatPlan(plan, applied)) };
      }
      case "status": {
        const status = kitStatus({ pluginRoot, root });
        const lines = [
          ...status.gates.map(
            (gate) =>
              `${gate.installed ? "ok  " : "miss"} ${gate.rule} ${gate.enforcement}: ${gate.gate} (${gate.where})\n`,
          ),
          ...status.files.map(
            (file) =>
              `${file.state === "edited" ? "note" : "miss"} ${file.path}: ${describe(file)}\n`,
          ),
          // A gate runs the project's own script where it kept one, so say which.
          ...status.kept
            .filter((line) => !status.files.some((file) => line.startsWith(`${file.path} `)))
            .map((line) => `note ${line}\n`),
        ];
        const installed = status.gates.filter((gate) => gate.installed).length;
        lines.push(
          `kit: ${installed} of ${status.gates.length} kit gates installed, ` +
            `${status.files.filter((file) => file.state !== "edited").length} kit files missing or outdated\n`,
        );
        return { code: status.ok ? 0 : 1, out: emit(status, lines.join("")) };
      }
      case "allowlist": {
        if (typeof values.findings !== "string") {
          throw new UsageError("allowlist needs --findings <file>");
        }
        const rules = list(values.rule);
        if (values.write && rules.length === 0) {
          throw new UsageError(
            "--write needs --rule <IDs>: name each rule whose findings to record",
          );
        }
        const plan = planAllowlists({
          root,
          findingsFile: path.resolve(cwd, values.findings),
          rules,
          owner: values.owner,
          expires: values.expires,
          ...(typeof values.reason === "string" ? { reason: values.reason } : {}),
        });
        const written = values.write ? applyAllowlists(plan) : [];
        const lines = [`cross-stack-standard kit, allowlist${values.write ? ", written" : ""}`];
        for (const entry of plan.summary) {
          const listed = entry.listed > 0 ? `, ${entry.listed} already listed` : "";
          const adds = entry.selected
            ? `; ${values.write ? "added" : "would add"} ${entry.add} ${entry.add === 1 ? "entry" : "entries"}`
            : "";
          lines.push(
            `${entry.rule.padEnd(8)} ${entry.findings} finding${entry.findings === 1 ? "" : "s"}${listed}${adds}`,
          );
        }
        if (plan.summary.length === 0) lines.push("no findings were recorded");
        for (const file of written) lines.push(`wrote   ${file}`);
        for (const note of plan.notes) lines.push(`note    ${note}`);
        return {
          code: 0,
          out: emit(
            {
              written,
              summary: plan.summary,
              files: plan.actions.map(({ path: file, added }) => ({ path: file, added })),
              notes: plan.notes,
            },
            `${lines.join("\n")}\n`,
          ),
        };
      }
      default:
        throw new UsageError(command ? `unknown command "${command}"` : "no command");
    }
  } catch (error) {
    if (error instanceof KitError) throw new UsageError(error.message);
    throw error;
  }
}

function describe(file) {
  if (file.state === "create") return "missing";
  if (file.state === "update") return "an older kit's file";
  return file.detail ?? file.state;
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
      process.stderr.write(`kit: ${error.message}\n${USAGE}\n`);
      process.exitCode = 2;
    } else {
      throw error;
    }
  }
}
