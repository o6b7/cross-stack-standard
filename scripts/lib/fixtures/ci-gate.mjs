/**
 * Gate command for `ci` gates: runs one step of a workflow the kit ships, in the work directory,
 * the way GitHub Actions runs a `run:` step on its Linux runners (bash with `-eo pipefail`), and
 * passes the step's exit code through (0 clean, 1 the check failed; anything else is not a
 * verdict).
 *
 *   node scripts/lib/fixtures/ci-gate.mjs --workflow <file> --job <job> --step <step id> --root <dir>
 *
 * The step is the one whose `id` or `name` equals `--step` in the job `--job` (the gate's id and
 * discriminator), and it must have a `run:` command. A step whose command reads a `${{ }}`
 * expression cannot run outside Actions and is an error, as is a missing bash (Windows without
 * Git Bash). The verdict line names the job and the step, because the check the step runs, such
 * as Pint or PHPStan, prints no rule id: violation fixtures match it with `expect.idPattern`.
 *
 * @module scripts/lib/fixtures/ci-gate
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { isEntryPoint } from "../entry.mjs";
import { parseWorkflowSteps } from "../gate-presence/workflow-steps.mjs";

/** Exit code of a usage or configuration error. */
export const ERROR_EXIT = 2;

const USAGE =
  "usage: ci-gate.mjs --workflow <file> --job <job> --step <step id> --root <work directory>";

/** Usage or configuration error (exit 2). */
export class CiGateError extends Error {
  constructor(message) {
    super(message);
    this.name = "CiGateError";
  }
}

/**
 * The step a `ci` gate names.
 *
 * @param {string} text Workflow YAML.
 * @param {{ job: string, step: string }} gate
 * @returns {import("../gate-presence/workflow-steps.mjs").WorkflowStep & { run: string }}
 * @throws {CiGateError} When the job has no such step, or the step cannot run here.
 */
export function findStep(text, { job, step }) {
  const found = parseWorkflowSteps(text).find(
    (candidate) => candidate.job === job && (candidate.id === step || candidate.name === step),
  );
  if (!found) throw new CiGateError(`the workflow has no step "${step}" in job ${job}`);
  if (!found.run) {
    throw new CiGateError(`step "${step}" in job ${job} has no run: command to repeat locally`);
  }
  if (found.run.includes("${{")) {
    throw new CiGateError(
      `step "${step}" in job ${job} reads a \${{ }} expression, which only Actions can evaluate`,
    );
  }
  return /** @type {any} */ (found);
}

function parseArgs(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const name = argv[index];
    const key = { "--workflow": "workflow", "--job": "job", "--step": "step", "--root": "root" }[
      name
    ];
    if (!key || index + 1 >= argv.length) throw new CiGateError(`${USAGE} (got ${name})`);
    options[key] = argv[index + 1];
    index += 1;
  }
  for (const key of ["workflow", "job", "step", "root"]) {
    if (!options[key]) throw new CiGateError(USAGE);
  }
  return options;
}

/**
 * Run the gate command.
 *
 * @param {string[]} argv Arguments after the script path.
 * @param {{ env?: NodeJS.ProcessEnv, write?: (text: string) => void, bash?: string }} [io]
 * @returns {number} Exit code.
 */
export function main(argv, io = {}) {
  const env = io.env ?? process.env;
  const write = io.write ?? ((text) => process.stdout.write(text));
  if (argv.includes("--help") || argv.includes("-h")) {
    write(`${USAGE}\n`);
    return 0;
  }
  try {
    const options = parseArgs(argv);
    let text;
    try {
      text = fs.readFileSync(options.workflow, "utf8");
    } catch (error) {
      throw new CiGateError(`cannot read ${options.workflow}: ${error.message}`);
    }
    const step = findStep(text, options);
    const label = `ci ${options.job}/${options.step}`;
    // Without GITHUB_ACTIONS, PHPStan and other tools print their usual report instead of
    // workflow annotations, which would land on the pull request of the repository running the
    // fixtures.
    const { GITHUB_ACTIONS: _actions, ...stepEnv } = env;
    const args = ["--noprofile", "--norc", "-eo", "pipefail", "-c", step.run];
    const run = spawnSync(io.bash ?? "bash", args, {
      cwd: path.resolve(options.root),
      env: { ...stepEnv, CI: "true" },
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (run.error) {
      throw new CiGateError(`cannot run bash for step "${options.step}": ${run.error.message}`);
    }
    const exit = run.status ?? run.signal;
    write(
      run.status === 0
        ? `${label}: the step passed\n`
        : `${label}: the step failed (exit ${exit})\n`,
    );
    if (run.stdout.trim() !== "") write(`--- step stdout\n${run.stdout.trimEnd()}\n`);
    if (run.stderr.trim() !== "") write(`--- step stderr\n${run.stderr.trimEnd()}\n`);
    return run.status ?? ERROR_EXIT;
  } catch (error) {
    const message = error instanceof CiGateError ? error.message : String(error?.stack ?? error);
    write(`ci-gate: ${message}\n`);
    return ERROR_EXIT;
  }
}

if (isEntryPoint(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
