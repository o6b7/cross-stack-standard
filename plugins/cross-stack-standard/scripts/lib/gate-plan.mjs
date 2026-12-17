/**
 * What the Stop gate runs: the configured script (`check:fast` by default) in the root directory
 * of each of the manifest's tracks, with Composer and with npm, wherever the directory's
 * composer.json or package.json defines it. The Stop handler runs the plan; SessionStart names
 * it to the user at startup. Reading the plan starts no process.
 *
 * @module plugins/cross-stack-standard/scripts/lib/gate-plan
 */

import path from "node:path";

import { TRACKS } from "./manifest.mjs";
import { isWithin, readTextCapped, relativePosix, samePath } from "./project.mjs";

/** Largest composer.json or package.json read for its scripts. */
const MAX_MANIFEST_BYTES = 1024 * 1024;

/**
 * @typedef {object} PlanEntry
 * @property {"composer" | "npm"} ecosystem
 * @property {string} dir Absolute directory the script runs in.
 * @property {string} rel `dir` relative to the project directory (`.` for the project itself).
 * @property {string} display The command as people type it, e.g. `npm run check:fast`.
 */

const ECOSYSTEMS = Object.freeze([
  {
    ecosystem: "composer",
    file: "composer.json",
    display: (command) => `composer run-script ${command}`,
    defines: (value) =>
      (typeof value === "string" && value.trim() !== "") ||
      (Array.isArray(value) &&
        value.length > 0 &&
        value.every((step) => typeof step === "string" && step.trim() !== "")),
  },
  {
    ecosystem: "npm",
    file: "package.json",
    display: (command) => `npm run ${command}`,
    defines: (value) => typeof value === "string" && value.trim() !== "",
  },
]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * The directories the gate runs in: the root of each declared track, in track order, without
 * duplicates. A track's root comes from the manifest's `trackRoots` (a project-relative
 * directory, or a list of them); a track without one, and an entry that is not a directory
 * inside the project, use the project directory. A manifest without valid tracks uses the
 * project directory.
 *
 * @param {import("./manifest.mjs").ManifestInfo} info
 * @param {string} projectRoot
 * @returns {{ dirs: string[], problems: string[] }}
 */
export function trackDirs(info, projectRoot) {
  const roots = info.manifest?.trackRoots;
  const tracks = TRACKS.filter((track) => info.tracks.includes(track));
  const dirs = [];
  const problems = [];
  const add = (dir) => {
    if (!dirs.some((known) => samePath(known, dir))) dirs.push(dir);
  };
  if (tracks.length === 0) add(projectRoot);
  for (const track of tracks) {
    const value = isPlainObject(roots) && Object.hasOwn(roots, track) ? roots[track] : ".";
    const list = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
    if (list.length === 0) problems.push(`trackRoots.${track} is not a directory or a list`);
    for (const entry of list.length === 0 ? ["."] : list) {
      const valid = typeof entry === "string" && entry !== "" && !path.isAbsolute(entry);
      const dir = valid ? path.resolve(projectRoot, entry) : null;
      if (dir === null || !isWithin(dir, projectRoot)) {
        problems.push(`trackRoots.${track} entry ${JSON.stringify(entry)} is outside the project`);
        add(projectRoot);
      } else {
        add(dir);
      }
    }
  }
  return { dirs, problems };
}

/**
 * Whether the composer.json or package.json in `dir` defines the script `command`.
 *
 * @param {string} dir
 * @param {(typeof ECOSYSTEMS)[number]} ecosystem
 * @param {string} command
 * @returns {boolean}
 */
function definesScript(dir, ecosystem, command) {
  const text = readTextCapped(path.join(dir, ecosystem.file), MAX_MANIFEST_BYTES);
  if (text === null) return false;
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return false;
  }
  const scripts = parsed?.scripts;
  return (
    isPlainObject(scripts) && Object.hasOwn(scripts, command) && ecosystem.defines(scripts[command])
  );
}

/**
 * The scripts the gate runs: in each track directory, the Composer script and then the npm
 * script named `command`, when defined.
 *
 * @param {{ manifest: import("./manifest.mjs").ManifestInfo, projectRoot: string, command: string }} options
 * @returns {{ entries: PlanEntry[], problems: string[] }}
 */
export function gatePlan({ manifest, projectRoot, command }) {
  const { dirs, problems } = trackDirs(manifest, projectRoot);
  /** @type {PlanEntry[]} */
  const entries = [];
  for (const dir of dirs) {
    for (const ecosystem of ECOSYSTEMS) {
      if (!definesScript(dir, ecosystem, command)) continue;
      entries.push({
        ecosystem: ecosystem.ecosystem,
        dir,
        rel: relativePosix(projectRoot, dir),
        display: ecosystem.display(command),
      });
    }
  }
  return { entries, problems };
}
