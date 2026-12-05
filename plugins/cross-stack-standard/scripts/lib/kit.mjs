/**
 * The kit installer (ADR 0023): plans and applies the kit's files in an adopted project, for the
 * adopt, upgrade and doctor skills, through scripts/kit.mjs. Node.js built-ins only; it reads the
 * plugin's templates and the project, writes only inside the project, and never touches the
 * network or starts a package manager: the packages the kit's files need are installed by the
 * skill, after the user's yes.
 *
 * The kit's files are of three kinds:
 *
 *   owned  the kit's from then on: the gate tests, the gate package, the project tool and the
 *          reusable CI workflow. A newer kit replaces one the project never edited and keeps an
 *          edited one until the user decides.
 *   seed   written when the project has none and the project's own afterwards: the PHPStan and
 *          Pint configuration, the Pest bootstrap, the calling workflow and, on request, the
 *          application templates.
 *   merge  the project's own file with the kit's entries added: composer.json and phpunit.xml,
 *          and for an existing project the PHPStan floor in the manifest.
 *
 * `.cross-stack/kit-files.json` records the hash of every owned file as installed, which is how a
 * later run tells an untouched file from an edited one.
 *
 * @module plugins/cross-stack-standard/scripts/lib/kit
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

/** Project-relative path of the manifest. */
export const MANIFEST_PATH = ".cross-stack/standard.json";

/** Project-relative path of the record of installed kit files. */
export const RECORD_PATH = ".cross-stack/kit-files.json";

/** Composer name of the Laravel gate package. */
export const LARAVEL_PACKAGE = "o6b7/cross-stack-standard-laravel";

/** The development packages the Laravel kit's scripts and tests run, besides the gate package. */
export const LARAVEL_DEV_PACKAGES = Object.freeze([
  "pestphp/pest",
  "pestphp/pest-plugin-laravel",
  "larastan/larastan",
  "laravel/pint",
]);

/** The PHPStan level and floor an existing project starts at (ADR 0038). */
export const EXISTING_PHPSTAN_LEVEL = 6;

/** The floor a manifest without `rules.BE-004.minLevel` has. */
const DEFAULT_PHPSTAN_FLOOR = 8;

const PHPSTAN_CONFIGS = Object.freeze(["phpstan.neon", "phpstan.neon.dist", "phpstan.dist.neon"]);
const PHPUNIT_CONFIGS = Object.freeze(["phpunit.xml", "phpunit.xml.dist", "phpunit.dist.xml"]);
const PHPSTAN_BASELINE = "phpstan-baseline.neon";
const EXTENSION_INCLUDE = `vendor/${LARAVEL_PACKAGE}/extension.neon`;
const TOOL_PATH = ".cross-stack/bin/cross-stack.mjs";
const PACKAGE_DIR = ".cross-stack/vendor/laravel";
const WORKFLOWS_DIR = ".github/workflows";

/** The `test` script of the Laravel skeleton, which the kit's replaces (it extends it). */
const SKELETON_TEST_SCRIPTS = Object.freeze([
  ["@php artisan config:clear --ansi @no_additional_args", "@php artisan test"],
  ["@php artisan config:clear --ansi", "@php artisan test"],
]);

/** The application templates, copied only on request (ADR 0115). */
const APP_TEMPLATES = Object.freeze([
  "app/Http/Middleware/StripServerOwnedFields.php",
  "app/Models/Concerns/StampsServerOwnedFields.php",
]);

/** A problem the user can fix: a missing manifest, an unreadable file, an unsafe path. */
export class KitError extends Error {}

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function abs(root, relative) {
  return path.join(root, ...relative.split("/"));
}

/** `dir/name` for a project-relative directory, without a leading `./`. */
function inDir(dir, name) {
  return dir === "." ? name : `${dir}/${name}`;
}

function isText(buffer) {
  return !buffer.subarray(0, 8000).includes(0);
}

/**
 * SHA-256 of a kit file, as the plugin's template hashes record it: text is hashed with LF line
 * endings, so a checkout that converts line endings is not read as an edit.
 *
 * @param {Buffer} buffer
 * @returns {string}
 */
export function kitHash(buffer) {
  const normal =
    isText(buffer) && buffer.includes(13)
      ? Buffer.from(buffer.toString("utf8").replaceAll("\r\n", "\n"))
      : buffer;
  return crypto.createHash("sha256").update(normal).digest("hex");
}

/**
 * The kit version as Composer reads a version: SemVer's `-dev.0` and `-rc.1` are not Composer
 * versions, `-dev` and `-RC1` are.
 *
 * @param {string} version The kit's SemVer version.
 * @returns {string}
 */
export function composerVersion(version) {
  const match = /^(\d+\.\d+\.\d+)(?:-([a-z]+)(?:\.(\d+))?)?$/i.exec(version);
  if (!match) throw new KitError(`the kit version ${version} is not a version Composer can pin`);
  const [, core, label, number] = match;
  if (label === undefined) return core;
  const name = label.toLowerCase();
  if (name === "dev") return `${core}-dev`;
  if (name === "rc") return `${core}-RC${number ?? "1"}`;
  if (name === "alpha" || name === "beta") return `${core}-${name}${number ?? "1"}`;
  throw new KitError(`the kit version ${version} is not a version Composer can pin`);
}

function readFileOrNull(file) {
  try {
    return fs.readFileSync(file);
  } catch {
    return null;
  }
}

function readJson(file, label) {
  const buffer = readFileOrNull(file);
  if (buffer === null) throw new KitError(`${label} not found`);
  try {
    return JSON.parse(buffer.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new KitError(`${label} is not valid JSON (${error.message})`);
  }
}

/** Every file under `dir`, as sorted paths relative to it with `/` separators. */
function listFiles(dir) {
  const out = [];
  const walk = (current, prefix) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
      if (entry.isDirectory()) walk(path.join(current, entry.name), relative);
      else if (entry.isFile()) out.push(relative);
    }
  };
  walk(dir, "");
  return out.sort();
}

/**
 * Refuses a destination that is, or sits below, a symbolic link: a link could lead a write out of
 * the project.
 */
function assertNoLink(root, relative) {
  let current = root;
  for (const part of relative.split("/")) {
    current = path.join(current, part);
    let stats;
    try {
      stats = fs.lstatSync(current);
    } catch {
      return;
    }
    if (stats.isSymbolicLink()) {
      throw new KitError(
        `${relative}: ${path.relative(root, current).split(path.sep).join("/")} is a symbolic link; the kit writes only regular files inside the project`,
      );
    }
  }
}

function firstExisting(root, dir, names) {
  for (const name of names) {
    const relative = inDir(dir, name);
    try {
      if (fs.statSync(abs(root, relative)).isFile()) return relative;
    } catch {
      // Try the next name.
    }
  }
  return null;
}

/** The directories of a track: `trackRoots.<track>`, or the project root. */
function trackDirs(manifest, track) {
  const roots = isPlainObject(manifest.trackRoots) ? manifest.trackRoots : {};
  const value = Object.hasOwn(roots, track) ? roots[track] : ".";
  const list = Array.isArray(value) ? value : [value];
  const dirs = list
    .filter((entry) => typeof entry === "string")
    .map(
      (entry) =>
        entry
          .replaceAll("\\", "/")
          .replace(/^(?:\.\/)+/, "")
          .replace(/\/+$/, "") || ".",
    );
  for (const dir of dirs) {
    if (
      dir !== "." &&
      (dir.startsWith("/") || /^[A-Za-z]:/.test(dir) || dir.split("/").includes(".."))
    ) {
      throw new KitError(
        `${MANIFEST_PATH}: trackRoots.${track} names ${dir}, which is not a directory inside the project`,
      );
    }
  }
  return [...new Set(dirs)];
}

/**
 * Where the repository's root is, seen from the project root: `.` when the project root is the
 * repository root or no repository is found, otherwise the relative path up to it.
 */
function repositoryRootFrom(root) {
  let dir = root;
  for (;;) {
    if (fs.existsSync(path.join(dir, ".git"))) {
      return dir === root ? "." : path.relative(root, dir).split(path.sep).join("/");
    }
    const parent = path.dirname(dir);
    if (parent === dir) return ".";
    dir = parent;
  }
}

// ---------------------------------------------------------------------------------------------
// Rendering the seeds
// ---------------------------------------------------------------------------------------------

/** The kit's phpstan.neon.dist for an existing project: level 6, with the baseline included. */
export function renderExistingPhpstan(template) {
  const level = template.replace(/^( +level:) *8$/m, `$1 ${EXISTING_PHPSTAN_LEVEL}`);
  const include = `    - ${EXTENSION_INCLUDE}\n`;
  if (level === template || !level.includes(include)) {
    throw new KitError("the kit's phpstan.neon.dist has no level 8 line or no extension include");
  }
  return level.replace(include, `${include}    - ${PHPSTAN_BASELINE}\n`);
}

/** The kit's pint.json without the rule that rewrites every file of an existing project. */
export function renderExistingPint(template) {
  const config = JSON.parse(template);
  if (isPlainObject(config.rules)) {
    delete config.rules.declare_strict_types;
    if (Object.keys(config.rules).length === 0) delete config.rules;
  }
  return `${JSON.stringify(config, null, 2)}\n`;
}

/** The calling workflow with one quality job for each Laravel app directory. */
export function renderQualityWorkflow(template, apps) {
  const marker = "\n  laravel:\n";
  const at = template.indexOf(marker);
  if (at === -1) throw new KitError("the kit's quality.yml has no laravel job");
  const head = template.slice(0, at + 1);
  const job = template.slice(at + 1).replace(/\n+$/, "\n");
  const jobs = apps.map((app, index) => {
    const named = index === 0 ? job : job.replace("  laravel:\n", `  laravel-${index + 1}:\n`);
    // A plain path needs no quotes in YAML; anything else is written as a JSON string.
    const directory = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(app) ? app : JSON.stringify(app);
    return app === "." ? named : `${named}    with:\n      working-directory: ${directory}\n`;
  });
  return head + jobs.join("\n");
}

// ---------------------------------------------------------------------------------------------
// Merging
// ---------------------------------------------------------------------------------------------

function sameScript(a, b) {
  const list = (value) => (Array.isArray(value) ? value : [value]);
  return JSON.stringify(list(a)) === JSON.stringify(list(b));
}

function withToolPrefix(value, prefix) {
  const fix = (text) => text.replaceAll(TOOL_PATH, `${prefix}${TOOL_PATH}`);
  return Array.isArray(value) ? value.map(fix) : fix(value);
}

/**
 * Merges the kit's Composer entries into a project's composer.json: its scripts and their
 * descriptions, the path repository of the gate package and the package itself in require-dev.
 * A script the project already defines differently is kept and reported, except the skeleton's
 * `test`, which the kit's extends, and a script named in `replaceScripts`.
 *
 * @param {string} text The project's composer.json.
 * @param {object} options
 * @param {{ scripts: Record<string, string | string[]>, "scripts-descriptions"?: Record<string, string> }} options.kit
 *   The kit's composer.merge.json.
 * @param {string} options.prefix `../` for each directory between the app and the project root.
 * @param {string} options.version The Composer version the gate package is pinned at.
 * @param {ReadonlySet<string>} [options.replaceScripts]
 * @returns {{ text: string, changes: string[], conflicts: string[], missingPackages: string[],
 *   directPhpunit: boolean, allowsPestPlugin: boolean }} `allowsPestPlugin` is whether the
 *   project's `allow-plugins` already trusts Pest's Composer plugin; without it a Composer that
 *   cannot ask refuses to install Pest.
 */
export function mergeComposer(text, { kit, prefix, version, replaceScripts = new Set() }) {
  let composer;
  try {
    composer = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    throw new KitError(`composer.json is not valid JSON (${error.message})`);
  }
  if (!isPlainObject(composer)) throw new KitError("composer.json is not a JSON object");
  const changes = [];
  const conflicts = [];

  if (composer.scripts !== undefined && !isPlainObject(composer.scripts)) {
    throw new KitError("composer.json: scripts is not an object");
  }
  const scripts = composer.scripts ?? {};
  const added = [];
  const replaced = [];
  for (const [name, kitValue] of Object.entries(kit.scripts)) {
    const value = withToolPrefix(kitValue, prefix);
    if (!Object.hasOwn(scripts, name)) {
      scripts[name] = value;
      added.push(name);
    } else if (sameScript(scripts[name], value)) {
      continue;
    } else if (
      replaceScripts.has(name) ||
      (name === "test" && SKELETON_TEST_SCRIPTS.some((stock) => sameScript(scripts[name], stock)))
    ) {
      scripts[name] = value;
      replaced.push(name);
    } else {
      conflicts.push(name);
    }
  }
  if (added.length > 0) changes.push(`adds the scripts ${added.join(", ")}`);
  if (replaced.length > 0) changes.push(`replaces the scripts ${replaced.join(", ")}`);
  if (added.length > 0 || replaced.length > 0) composer.scripts = scripts;

  const descriptions = kit["scripts-descriptions"] ?? {};
  const wanted = Object.entries(descriptions).filter(
    ([name]) =>
      (added.includes(name) || replaced.includes(name)) &&
      !Object.hasOwn(composer["scripts-descriptions"] ?? {}, name),
  );
  if (wanted.length > 0) {
    if (
      composer["scripts-descriptions"] !== undefined &&
      !isPlainObject(composer["scripts-descriptions"])
    ) {
      throw new KitError("composer.json: scripts-descriptions is not an object");
    }
    composer["scripts-descriptions"] = {
      ...(composer["scripts-descriptions"] ?? {}),
      ...Object.fromEntries(wanted),
    };
  }

  const url = `${prefix}${PACKAGE_DIR}`;
  const repository = {
    type: "path",
    url,
    options: { versions: { [LARAVEL_PACKAGE]: version } },
  };
  const repositories = composer.repositories;
  if (repositories !== undefined && !Array.isArray(repositories) && !isPlainObject(repositories)) {
    throw new KitError("composer.json: repositories is neither a list nor an object");
  }
  const entries = Array.isArray(repositories) ? repositories : Object.values(repositories ?? {});
  const existing = entries.find(
    (entry) => isPlainObject(entry) && entry.type === "path" && entry.url === url,
  );
  if (existing === undefined) {
    if (Array.isArray(repositories)) repositories.push(repository);
    else if (isPlainObject(repositories)) repositories["cross-stack-standard-laravel"] = repository;
    else composer.repositories = [repository];
    changes.push(`adds the path repository ${url}`);
  } else if (existing.options?.versions?.[LARAVEL_PACKAGE] !== version) {
    existing.options = {
      ...(isPlainObject(existing.options) ? existing.options : {}),
      versions: {
        ...(isPlainObject(existing.options?.versions) ? existing.options.versions : {}),
        [LARAVEL_PACKAGE]: version,
      },
    };
    changes.push(`pins the path repository ${url} at ${version}`);
  }

  if (composer["require-dev"] !== undefined && !isPlainObject(composer["require-dev"])) {
    throw new KitError("composer.json: require-dev is not an object");
  }
  const dev = composer["require-dev"] ?? {};
  if (dev[LARAVEL_PACKAGE] !== version) {
    dev[LARAVEL_PACKAGE] = version;
    composer["require-dev"] = composer.config?.["sort-packages"] === true ? sortPackages(dev) : dev;
    changes.push(`requires ${LARAVEL_PACKAGE} ${version} for development`);
  }

  const required = { ...(isPlainObject(composer.require) ? composer.require : {}), ...dev };
  const missingPackages = LARAVEL_DEV_PACKAGES.filter((name) => !Object.hasOwn(required, name));

  const allowPlugins = isPlainObject(composer.config)
    ? composer.config["allow-plugins"]
    : undefined;
  const indent = /^([ \t]+)"/m.exec(text)?.[1] ?? "    ";
  return {
    text:
      changes.length > 0
        ? keepInlineLists(text, `${JSON.stringify(composer, null, indent)}\n`)
        : text,
    changes,
    conflicts,
    missingPackages,
    directPhpunit: Object.hasOwn(required, "phpunit/phpunit"),
    allowsPestPlugin:
      allowPlugins === true ||
      (isPlainObject(allowPlugins) && allowPlugins["pestphp/pest-plugin"] === true),
  };
}

/**
 * Puts a list back on one line where the project's file had it on one line (the skeleton's
 * `"keywords": ["laravel", "framework"]`), so that the merge changes only what it adds.
 */
function keepInlineLists(original, output) {
  let result = output;
  const inline = /^[ \t]*("(?:[^"\\]|\\.)*"): (\[[^\n]*\]),?[ \t]*$/gm;
  for (const [, key, list] of original.matchAll(inline)) {
    let value;
    try {
      value = JSON.parse(list);
    } catch {
      continue;
    }
    if (!Array.isArray(value) || value.length === 0) continue;
    if (value.some((item) => item !== null && typeof item === "object")) continue;
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expanded = new RegExp(`^([ \\t]*)${escaped}: \\[\\n(?:[^\\n]*\\n)*?\\1\\]`, "gm");
    const hits = [...result.matchAll(expanded)].filter((hit) => {
      try {
        const parsed = JSON.parse(hit[0].slice(hit[0].indexOf("[")));
        return JSON.stringify(parsed) === JSON.stringify(value);
      } catch {
        return false;
      }
    });
    if (hits.length === 1) result = result.replace(hits[0][0], `${hits[0][1]}${key}: ${list}`);
  }
  return result;
}

/** Composer's own order with `sort-packages`: platform packages first, then by name. */
function sortPackages(packages) {
  const platform = (name) =>
    /^(?:php(?:-64bit|-ipv6|-zts|-debug)?|hhvm|(?:ext|lib)-[a-z0-9](?:[_.-]?[a-z0-9]+)*|composer(?:-(?:plugin|runtime)-api)?)$/i.test(
      name,
    );
  const rank = (name) => (platform(name) ? `0-${name}` : `1-${name}`);
  return Object.fromEntries(
    Object.entries(packages).sort(([a], [b]) =>
      rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0,
    ),
  );
}

function maskComments(xml) {
  return xml.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "));
}

/** The attributes of the `<phpunit>` element of the kit's phpunit.merge.xml. */
export function phpunitMergeAttributes(template) {
  const tag = /<phpunit\b[^>]*>/.exec(maskComments(template));
  if (!tag) throw new KitError("the kit's phpunit.merge.xml has no <phpunit> element");
  return Object.fromEntries(
    [...tag[0].matchAll(/([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]),
  );
}

/**
 * Merges the kit's PHPUnit settings into a project's phpunit.xml: each attribute is set on the
 * root element, and every `<env>` element gets `force="true"`. Everything else is kept as it is,
 * formatting included.
 *
 * @param {string} text The project's phpunit.xml.
 * @param {Record<string, string>} attributes
 * @returns {{ text: string, changes: string[] }}
 */
export function mergePhpunit(text, attributes) {
  const masked = maskComments(text);
  const root = /<phpunit\b[^>]*>/.exec(masked);
  if (!root) throw new KitError("phpunit.xml has no <phpunit> element");
  const changes = [];
  let tag = text.slice(root.index, root.index + root[0].length);
  const set = [];
  for (const [name, value] of Object.entries(attributes)) {
    const attribute = new RegExp(`(\\s${name}\\s*=\\s*)(["'])(.*?)\\2`, "s");
    const found = attribute.exec(tag);
    if (found === null) {
      const close = /\s*\/?>$/.exec(tag);
      const body = tag.slice(0, close.index);
      const lastLine = /\n([ \t]+)\S[^\n]*$/.exec(body);
      const separator = lastLine ? `\n${lastLine[1]}` : " ";
      tag = `${body}${separator}${name}="${value}"${close[0]}`;
      set.push(name);
    } else if (found[3] !== value) {
      tag = tag.replace(attribute, `$1"${value}"`);
      set.push(name);
    }
  }
  if (set.length > 0)
    changes.push(
      `sets ${set.map((name) => `${name}="${attributes[name]}"`).join(" and ")} on <phpunit>`,
    );
  let merged = text.slice(0, root.index) + tag;
  let cursor = root.index + root[0].length;
  let forced = 0;
  for (const env of masked.matchAll(/<env\b[^>]*>/g)) {
    if (env.index < cursor) continue;
    let element = text.slice(env.index, env.index + env[0].length);
    const force = /(\sforce\s*=\s*)(["'])(.*?)\2/s.exec(element);
    if (force === null) {
      const close = /\s*\/?>$/.exec(element);
      element = `${element.slice(0, close.index)} force="true"${close[0].trimStart()}`;
      forced += 1;
    } else if (force[3] !== "true") {
      element = element.replace(/(\sforce\s*=\s*)(["'])(.*?)\2/s, '$1"true"');
      forced += 1;
    }
    merged += text.slice(cursor, env.index) + element;
    cursor = env.index + env[0].length;
  }
  merged += text.slice(cursor);
  if (forced > 0)
    changes.push(`sets force="true" on ${forced} <env> element${forced === 1 ? "" : "s"}`);
  return { text: changes.length > 0 ? merged : text, changes };
}

/** The level a PHPStan configuration file sets, as written: a number, `max`, or null. */
function writtenPhpstanLevel(text) {
  const match = /^[ \t]*level:[ \t]*(?:(\d+)|(max))[ \t]*(?:#.*)?$/m.exec(text);
  if (!match) return null;
  return match[2] ? 10 : Number(match[1]);
}

// ---------------------------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} KitAction
 * @property {"owned"|"seed"|"merge"|"stale"} type
 * @property {string} path Project-relative path, `/` separators.
 * @property {"create"|"update"|"replace"|"merge"|"remove"|"current"|"edited"|"keep"} state
 *   What applying does: the first five write, the last three leave the file alone. `edited` is an
 *   owned file that differs from the kit's and was not proven untouched; it waits for a decision.
 * @property {string} [detail]
 * @property {Buffer} [content] What a writing action writes.
 */

/**
 * @typedef {object} KitPlan
 * @property {string} version The kit's version.
 * @property {string} root Absolute project root.
 * @property {"new"|"existing"} mode
 * @property {string[]} tracks The manifest's tracks.
 * @property {string[]} apps The Laravel app directories, project-relative.
 * @property {KitAction[]} actions
 * @property {string[]} decisions What waits for the user's answer.
 * @property {string[]} needs What the kit cannot do itself.
 * @property {string[]} next The commands to run after applying, in order.
 * @property {string[]} notes
 * @property {Record<string, string>} record The hashes to record once applied.
 * @property {boolean} pendingPackages Whether an app still lacks a package the kit's files need.
 */

/**
 * Plans the kit's files for a project. Reads only; `applyKit` writes.
 *
 * @param {object} options
 * @param {string} options.pluginRoot The plugin's directory.
 * @param {string} options.root The project root, which holds `.cross-stack/standard.json`.
 * @param {"new"|"existing"} [options.mode] `existing` for a project with code of its own.
 * @param {Iterable<string>} [options.replace] Owned files to take from the kit although edited.
 * @param {Iterable<string>} [options.replaceScripts] Composer scripts to take from the kit.
 * @param {boolean} [options.appTemplates] Also seed the application templates.
 * @returns {KitPlan}
 */
export function planKit({
  pluginRoot,
  root,
  mode = "new",
  replace = [],
  replaceScripts = [],
  appTemplates = false,
}) {
  const templates = path.join(pluginRoot, "templates");
  const version = readJson(
    path.join(pluginRoot, "data", "version.json"),
    "the plugin's data/version.json",
  ).version;
  if (typeof version !== "string")
    throw new KitError("the plugin's data/version.json has no version");
  const manifest = readJson(abs(root, MANIFEST_PATH), MANIFEST_PATH);
  if (!isPlainObject(manifest)) throw new KitError(`${MANIFEST_PATH} is not a JSON object`);
  const tracks = Array.isArray(manifest.tracks)
    ? manifest.tracks.filter((track) => typeof track === "string")
    : [];
  const record = readRecord(root);
  const replaceSet = new Set(
    [...replace].map((entry) => entry.replaceAll("\\", "/").replace(/^\.\//, "")),
  );
  /** @type {KitPlan} */
  const plan = {
    version,
    root,
    mode,
    tracks,
    apps: [],
    actions: [],
    decisions: [],
    needs: [],
    next: [],
    notes: [],
    record: {},
    pendingPackages: false,
  };
  const template = (relative) => {
    const buffer = readFileOrNull(abs(templates, relative));
    if (buffer === null) throw new KitError(`the plugin has no template ${relative}`);
    return buffer;
  };

  const owned = (target, content) => {
    assertNoLink(root, target);
    const hash = kitHash(content);
    plan.record[target] = hash;
    const have = readFileOrNull(abs(root, target));
    if (have === null) {
      plan.actions.push({ type: "owned", path: target, state: "create", content });
      return;
    }
    const haveHash = kitHash(have);
    if (haveHash === hash) {
      plan.actions.push({ type: "owned", path: target, state: "current" });
    } else if (record.files[target] === haveHash) {
      plan.actions.push({
        type: "owned",
        path: target,
        state: "update",
        detail: "unchanged since the kit installed it",
        content,
      });
    } else if (replaceSet.has(target)) {
      plan.actions.push({ type: "owned", path: target, state: "replace", content });
    } else {
      // Recording the kit's hash would make the next run read the project's file as untouched.
      delete plan.record[target];
      if (record.files[target] !== undefined) plan.record[target] = record.files[target];
      const why =
        record.files[target] === undefined
          ? "exists and is not the kit's file"
          : "edited since the kit installed it";
      plan.actions.push({ type: "owned", path: target, state: "edited", detail: `${why}; kept` });
      plan.decisions.push(`${target} ${why}: keep it, or take the kit's with --replace ${target}`);
    }
  };
  const seed = (target, content, keptDetail) => {
    assertNoLink(root, target);
    if (fs.existsSync(abs(root, target))) {
      plan.actions.push({ type: "seed", path: target, state: "keep", detail: keptDetail });
    } else {
      plan.actions.push({ type: "seed", path: target, state: "create", content });
    }
  };

  // The project tool, for every track.
  owned(TOOL_PATH, template("shared/cross-stack/bin/cross-stack.mjs"));

  if (tracks.includes("laravel")) {
    planLaravel({
      plan,
      manifest,
      root,
      templates,
      template,
      owned,
      seed,
      mode,
      replaceScripts: new Set(replaceScripts),
      appTemplates,
    });
  }
  for (const track of tracks.filter((name) => name !== "laravel")) {
    plan.notes.push(`the kit has no files for the ${track} track yet; its rules apply as guidance`);
  }

  // A name that matches nothing is a typing mistake, and silence would read as "replaced".
  const ownedPaths = new Set(
    plan.actions.filter((action) => action.type === "owned").map((action) => action.path),
  );
  for (const target of replaceSet) {
    if (!ownedPaths.has(target)) {
      throw new KitError(`--replace ${target}: the kit installs no such file in this project`);
    }
  }

  // Files an earlier kit installed that this one no longer ships.
  for (const [target, hash] of Object.entries(record.files)) {
    if (
      Object.hasOwn(plan.record, target) ||
      plan.actions.some((action) => action.path === target)
    ) {
      continue;
    }
    const have = readFileOrNull(abs(root, target));
    if (have === null) continue;
    if (kitHash(have) === hash) {
      plan.actions.push({
        type: "stale",
        path: target,
        state: "remove",
        detail: "the kit no longer ships it, and it is unchanged since the kit installed it",
      });
    } else {
      plan.record[target] = hash;
      plan.actions.push({
        type: "stale",
        path: target,
        state: "edited",
        detail: "the kit no longer ships it, and the project edited it; kept",
      });
      plan.decisions.push(
        `${target} is no longer part of the kit and was edited: keep or delete it`,
      );
    }
  }
  // With nothing to write and every package in place there is nothing to run either.
  const changes = plan.actions.some(
    (action) => WRITES.has(action.state) || action.state === "remove",
  );
  if (!changes && !plan.pendingPackages) plan.next = [];
  return plan;
}

function planLaravel({
  plan,
  manifest,
  root,
  templates,
  template,
  owned,
  seed,
  mode,
  replaceScripts,
  appTemplates,
}) {
  const kitDir = path.join(templates, "laravel");
  const apps = trackDirs(manifest, "laravel");
  plan.apps = apps;
  const pinned = composerVersion(plan.version);

  for (const file of listFiles(path.join(kitDir, "vendor", "laravel"))) {
    owned(`${PACKAGE_DIR}/${file}`, template(`laravel/vendor/laravel/${file}`));
  }

  const kitComposer = JSON.parse(template("laravel/composer.merge.json").toString("utf8"));
  for (const name of replaceScripts) {
    if (!Object.hasOwn(kitComposer.scripts, name)) {
      throw new KitError(`--replace-script ${name}: the kit has no Composer script of that name`);
    }
  }
  const phpunitAttributes = phpunitMergeAttributes(
    template("laravel/phpunit.merge.xml").toString("utf8"),
  );
  const phpstanTemplate = template("laravel/phpstan.neon.dist").toString("utf8");
  const pintTemplate = template("laravel/pint.json").toString("utf8");
  let floor = null;

  for (const app of apps) {
    const at = (name) => inDir(app, name);
    const composerPath = at("composer.json");
    const composerText = readFileOrNull(abs(root, composerPath))?.toString("utf8") ?? null;
    if (composerText === null) {
      throw new KitError(
        `${composerPath} not found: the laravel track's directory has no Composer project`,
      );
    }
    const prefix = app === "." ? "" : "../".repeat(app.split("/").length);

    for (const file of listFiles(path.join(kitDir, "tests"))) {
      if (file === "Pest.php") continue;
      owned(at(`tests/${file}`), template(`laravel/tests/${file}`));
    }
    seed(
      at("tests/Pest.php"),
      template("laravel/tests/Pest.php"),
      "the project's own; it must bind Tests\\TestCase to the Feature tests, which the kit's feature tests need",
    );

    // PHPStan: the kit's configuration when the project has none, the project's own otherwise.
    const phpstanConfig = firstExisting(root, app, PHPSTAN_CONFIGS);
    if (phpstanConfig === null) {
      if (mode === "existing") {
        seed(at("phpstan.neon.dist"), Buffer.from(renderExistingPhpstan(phpstanTemplate)));
        seed(at(PHPSTAN_BASELINE), Buffer.from("parameters:\n    ignoreErrors: []\n"));
        floor = Math.min(floor ?? EXISTING_PHPSTAN_LEVEL, EXISTING_PHPSTAN_LEVEL);
      } else {
        seed(at("phpstan.neon.dist"), Buffer.from(phpstanTemplate));
      }
    } else {
      const text = readFileOrNull(abs(root, phpstanConfig))?.toString("utf8") ?? "";
      plan.actions.push({
        type: "seed",
        path: phpstanConfig,
        state: "keep",
        detail: "the project's own PHPStan configuration",
      });
      if (!text.includes(EXTENSION_INCLUDE)) {
        plan.needs.push(
          `${phpstanConfig}: include ${EXTENSION_INCLUDE} (the Standard's PHPStan rules) and vendor/larastan/larastan/extension.neon; check-phpstan-config then holds its level, paths and report settings`,
        );
      }
      if (mode === "existing") {
        // The errors of today go into a baseline the configuration includes; one it already
        // has, under any name, is kept.
        if (!/baseline/i.test(text)) {
          seed(at(PHPSTAN_BASELINE), Buffer.from("parameters:\n    ignoreErrors: []\n"));
          plan.needs.push(
            `${phpstanConfig}: include ${PHPSTAN_BASELINE}, which composer run-script baseline:update fills with today's errors`,
          );
        }
        const level = writtenPhpstanLevel(text);
        const wanted = Math.max(EXISTING_PHPSTAN_LEVEL, level ?? EXISTING_PHPSTAN_LEVEL);
        floor = Math.min(floor ?? wanted, wanted);
        if (level !== null && level < EXISTING_PHPSTAN_LEVEL) {
          plan.needs.push(
            `${phpstanConfig}: raise the level from ${level} to ${EXISTING_PHPSTAN_LEVEL} and regenerate the baseline (rule BE-004)`,
          );
        }
      }
    }

    seed(
      at("pint.json"),
      Buffer.from(mode === "existing" ? renderExistingPint(pintTemplate) : pintTemplate),
      "the project's own Pint configuration",
    );

    if (appTemplates) {
      for (const file of APP_TEMPLATES) {
        seed(at(file), template(`laravel/${file}`), "the project's own");
      }
    }

    const merged = mergeComposer(composerText, {
      kit: kitComposer,
      prefix,
      version: pinned,
      replaceScripts,
    });
    assertNoLink(root, composerPath);
    plan.actions.push(
      merged.changes.length > 0
        ? {
            type: "merge",
            path: composerPath,
            state: "merge",
            detail: merged.changes.join("; "),
            content: Buffer.from(merged.text),
          }
        : { type: "merge", path: composerPath, state: "current" },
    );
    for (const name of merged.conflicts) {
      plan.decisions.push(
        `${composerPath}: the project's own "${name}" script differs from the kit's and is kept: take the kit's with --replace-script ${name}, or make sure it does what the kit's does`,
      );
    }
    if (merged.missingPackages.length > 0) {
      plan.pendingPackages = true;
      plan.needs.push(
        `${composerPath}: the kit's scripts and tests need ${merged.missingPackages.join(", ")} as development packages`,
      );
    }
    if (merged.missingPackages.includes("pestphp/pest") && merged.directPhpunit) {
      plan.needs.push(
        `${composerPath}: it requires phpunit/phpunit itself, and each Pest release needs one PHPUnit major; remove that requirement, or hold Pest at the release for the project's PHPUnit, before adding Pest`,
      );
    }

    const phpunitPath = firstExisting(root, app, PHPUNIT_CONFIGS);
    if (phpunitPath === null) {
      plan.needs.push(
        `${at("phpunit.xml")}: not found; the kit's tests run in the project's Unit and Feature test suites`,
      );
    } else {
      assertNoLink(root, phpunitPath);
      const phpunit = mergePhpunit(
        readFileOrNull(abs(root, phpunitPath)).toString("utf8"),
        phpunitAttributes,
      );
      plan.actions.push(
        phpunit.changes.length > 0
          ? {
              type: "merge",
              path: phpunitPath,
              state: "merge",
              detail: phpunit.changes.join("; "),
              content: Buffer.from(phpunit.text),
            }
          : { type: "merge", path: phpunitPath, state: "current" },
      );
    }

    const where = app === "." ? "" : `cd ${app} && `;
    // In an existing project --minimal-changes keeps every locked package that can stay.
    const flags =
      mode === "existing" ? "--with-all-dependencies --minimal-changes" : "--with-all-dependencies";
    const install =
      merged.missingPackages.length > 0
        ? `composer require --dev ${merged.missingPackages.join(" ")} ${flags}`
        : `composer update ${LARAVEL_PACKAGE}`;
    if (merged.missingPackages.includes("pestphp/pest") && !merged.allowsPestPlugin) {
      plan.next.push(`${where}composer config allow-plugins.pestphp/pest-plugin true`);
    }
    plan.next.push(`${where}${install}`);
    plan.next.push(`${where}composer run-script format`);
    if (mode === "existing") plan.next.push(`${where}composer run-script baseline:update`);
    plan.next.push(`${where}composer run-script check`);
  }

  // The floor of an existing project, never below what the manifest already holds.
  const currentFloor = manifest.rules?.["BE-004"]?.minLevel;
  if (
    mode === "existing" &&
    floor !== null &&
    currentFloor === undefined &&
    floor !== DEFAULT_PHPSTAN_FLOOR
  ) {
    const next = structuredClone(manifest);
    next.rules = { ...(isPlainObject(next.rules) ? next.rules : {}) };
    next.rules["BE-004"] = {
      ...(isPlainObject(next.rules["BE-004"]) ? next.rules["BE-004"] : {}),
      minLevel: floor,
    };
    plan.actions.push({
      type: "merge",
      path: MANIFEST_PATH,
      state: "merge",
      detail: `sets rules.BE-004.minLevel to ${floor}, the PHPStan floor an existing project starts at`,
      content: Buffer.from(`${JSON.stringify(next, null, 2)}\n`),
    });
  }

  // CI: the reusable workflow is the kit's, the workflow that calls it the project's.
  const repositoryRoot = repositoryRootFrom(root);
  if (repositoryRoot !== ".") {
    plan.needs.push(
      `the repository root is ${repositoryRoot}, above the project root: copy the kit's templates/ci/laravel.yml and quality.yml into its ${WORKFLOWS_DIR}/ yourself, with the app's directory as working-directory`,
    );
  } else {
    owned(`${WORKFLOWS_DIR}/laravel.yml`, template("ci/laravel.yml"));
    seed(
      `${WORKFLOWS_DIR}/quality.yml`,
      Buffer.from(renderQualityWorkflow(template("ci/quality.yml").toString("utf8"), apps)),
      "the project's own; a workflow that runs on pull requests must call ./.github/workflows/laravel.yml, which check-workflows verifies",
    );
  }
}

function readRecord(root) {
  const file = abs(root, RECORD_PATH);
  if (!fs.existsSync(file)) return { version: null, files: {} };
  const value = readJson(file, RECORD_PATH);
  const files = isPlainObject(value?.files) ? value.files : {};
  return {
    version: typeof value?.version === "string" ? value.version : null,
    files: Object.fromEntries(Object.entries(files).filter(([, hash]) => typeof hash === "string")),
  };
}

const WRITES = new Set(["create", "update", "replace", "merge"]);

/**
 * Applies a plan: writes every creating, updating and merging action, removes the stale files and
 * records the owned files' hashes. Edited files and existing seeds are left alone.
 *
 * @param {KitPlan} plan
 * @returns {{ written: string[], removed: string[] }}
 */
export function applyKit(plan) {
  const written = [];
  const removed = [];
  for (const action of plan.actions) {
    const file = abs(plan.root, action.path);
    if (WRITES.has(action.state)) {
      assertNoLink(plan.root, action.path);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, action.content);
      written.push(action.path);
    } else if (action.state === "remove") {
      assertNoLink(plan.root, action.path);
      fs.rmSync(file, { force: true });
      removed.push(action.path);
    }
  }
  const record = {
    $comment:
      "Written by the Cross-Stack Standard's kit installer; do not edit. The SHA-256 of each kit file as installed (text with LF line endings), which is how an upgrade tells a file the project never edited from an edited one.",
    version: plan.version,
    files: Object.fromEntries(
      Object.entries(plan.record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
    ),
  };
  const recordText = `${JSON.stringify(record, null, 2)}\n`;
  const recordFile = abs(plan.root, RECORD_PATH);
  if (readFileOrNull(recordFile)?.toString("utf8") !== recordText) {
    assertNoLink(plan.root, RECORD_PATH);
    fs.mkdirSync(path.dirname(recordFile), { recursive: true });
    fs.writeFileSync(recordFile, recordText);
    written.push(RECORD_PATH);
  }
  return { written, removed };
}

// ---------------------------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} GateStatus
 * @property {string} rule
 * @property {string} enforcement
 * @property {string} gate The gate's kind and id.
 * @property {boolean} installed
 * @property {string} where The file that holds the gate, or what is missing.
 */

/**
 * Which of the rules the kit gates have their gate in this project: a Pest gate is a kit test
 * file that names the gate id, a PHPStan gate the gate package's extension in the project's
 * PHPStan configuration, a script gate the project tool's check in the `standard` Composer
 * script, and a CI gate the step of that name in the kit's workflow. Hook gates run with the
 * plugin and are not listed.
 *
 * @param {object} options
 * @param {string} options.pluginRoot
 * @param {string} options.root
 * @returns {{ gates: GateStatus[], files: KitAction[], needs: string[], kept: string[],
 *   ok: boolean }} `files` lists the kit's own files that are missing (`create`), an older kit's
 *   (`update`) or edited; `kept` what the project keeps in place of the kit's, such as a Composer
 *   script of its own, which a gate then runs; `ok` is false when a gate, or a file other than an
 *   edited one, is missing or outdated.
 */
export function kitStatus({ pluginRoot, root }) {
  const plan = planKit({ pluginRoot, root });
  const rules = readJson(
    path.join(pluginRoot, "data", "rules.json"),
    "the plugin's data/rules.json",
  ).rules;
  const gates = [];
  const laravel = plan.tracks.includes("laravel");
  const read = (relative) => readFileOrNull(abs(root, relative))?.toString("utf8") ?? null;
  for (const rule of Array.isArray(rules) ? rules : []) {
    if (rule.enforcement === "REVIEW" || !rule.gate || rule.gate.kind === "hook") continue;
    if (rule.track !== "laravel" && rule.track !== "shared") continue;
    if (!laravel) continue;
    const { kind, id } = rule.gate;
    const name = `${kind} ${id}`;
    for (const app of plan.apps) {
      const at = (file) => inDir(app, file);
      let where = null;
      let missing = "";
      if (kind === "pest") {
        const candidates = plan.actions
          .filter((action) => action.type === "owned" && action.path.startsWith(at("tests/")))
          .map((action) => action.path);
        where = candidates.find((file) => read(file)?.includes(`'${id}'`)) ?? null;
        missing = "no kit test in the project names it";
      } else if (kind === "phpstan") {
        const config = firstExisting(root, app, PHPSTAN_CONFIGS);
        where = config !== null && read(config).includes(EXTENSION_INCLUDE) ? config : null;
        missing = `no PHPStan configuration includes ${EXTENSION_INCLUDE}`;
      } else if (kind === "script") {
        let scripts = {};
        try {
          scripts = JSON.parse(read(at("composer.json")) ?? "{}").scripts ?? {};
        } catch {
          // Reported as missing below.
        }
        const standard = Array.isArray(scripts.standard) ? scripts.standard : [scripts.standard];
        const runs = standard.some(
          (line) =>
            typeof line === "string" &&
            new RegExp(`cross-stack\\.mjs\\s+${id}(?:\\s|$)`).test(line),
        );
        where = runs ? `${at("composer.json")} (the standard script)` : null;
        missing = `the standard Composer script does not run ${id}`;
      } else if (kind === "ci") {
        const workflow = `${WORKFLOWS_DIR}/laravel.yml`;
        where = new RegExp(`^\\s*- id: ${id}\\s*$`, "m").test(read(workflow) ?? "")
          ? workflow
          : null;
        missing = `${workflow} has no ${id} step`;
      } else {
        continue;
      }
      gates.push({
        rule: rule.id,
        enforcement: rule.enforcement,
        gate: name,
        installed: where !== null,
        where: where ?? missing,
      });
    }
  }
  const files = plan.actions
    .filter((action) => action.type === "owned" || action.type === "stale")
    .filter((action) => action.state !== "current")
    .map(({ type, path: file, state, detail }) => ({ type, path: file, state, detail }));
  return {
    gates,
    files,
    needs: plan.needs,
    kept: plan.decisions,
    ok: gates.every((gate) => gate.installed) && files.every((file) => file.state === "edited"),
  };
}

// ---------------------------------------------------------------------------------------------
// The first allowlists of an existing project
// ---------------------------------------------------------------------------------------------

const DEFAULT_ALLOWLISTS_DIR = ".cross-stack/allowlists";
const DEFAULT_ALLOWLIST_MAX_DAYS = 365;
const RULE_ID = /^(?:BE|WEB|MOB|SEC|I18N|UI|PROC|CI)-[0-9]{3}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The reason an entry gets when the user gives none. */
export const ADOPTION_REASON =
  "Existing code when the project adopted the Standard; fix it, or renew this entry with a reason of its own.";

/** What to say about a rule whose findings should not be recorded without a second look. */
const ALLOWLIST_NOTES = Object.freeze({
  "SEC-005":
    "SEC-005 lists API routes without authentication: a route that is public by design belongs in rules.SEC-005.publicRoutes, a custom authentication middleware in rules.SEC-005.authMiddleware, and any other is a vulnerability to fix; record one only on the user's explicit decision",
  "SEC-006":
    "SEC-006 lists unauthenticated API routes without a rate limit: adding throttle middleware is usually quicker than recording them",
});

function parseDay(text) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return null;
  const time = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return new Date(time).toISOString().slice(0, 10) === text ? time : null;
}

/**
 * Plans a project's first allowlist entries from the findings its gates recorded. The kit's Pest
 * gates append each finding that no entry excuses to the file the environment variable
 * CROSS_STACK_STANDARD_RECORD_FINDINGS names, as a line of JSON with `rule`, `match` and
 * `message`. Only the rules named in `rules` get entries; without any, the plan is the summary.
 * Entries a rule's allowlist already holds are kept as they are.
 *
 * @param {object} options
 * @param {string} options.root The project root.
 * @param {string} options.findingsFile The recorded findings.
 * @param {Iterable<string>} [options.rules] The rules to write entries for.
 * @param {string} [options.owner] Who removes the entries.
 * @param {string} [options.expires] Their last valid day, YYYY-MM-DD.
 * @param {string} [options.reason]
 * @param {string} [options.today] YYYY-MM-DD in UTC; defaults to the current date.
 * @returns {{ root: string, summary: { rule: string, findings: number, listed: number,
 *   add: number, selected: boolean }[], actions: { path: string, added: number,
 *   content: Buffer }[], notes: string[] }}
 */
export function planAllowlists({
  root,
  findingsFile,
  rules = [],
  owner,
  expires,
  reason = ADOPTION_REASON,
  today = new Date().toISOString().slice(0, 10),
}) {
  const manifest = readJson(abs(root, MANIFEST_PATH), MANIFEST_PATH);
  if (!isPlainObject(manifest)) throw new KitError(`${MANIFEST_PATH} is not a JSON object`);
  const buffer = readFileOrNull(findingsFile);
  if (buffer === null) throw new KitError(`${findingsFile} not found: no findings were recorded`);

  /** @type {Map<string, Map<string, string>>} */
  const byRule = new Map();
  for (const [index, line] of buffer.toString("utf8").split("\n").entries()) {
    if (line.trim() === "") continue;
    let finding;
    try {
      finding = JSON.parse(line);
    } catch {
      throw new KitError(`${findingsFile}: line ${index + 1} is not JSON`);
    }
    if (
      !isPlainObject(finding) ||
      typeof finding.rule !== "string" ||
      !RULE_ID.test(finding.rule) ||
      typeof finding.match !== "string" ||
      finding.match === ""
    ) {
      throw new KitError(
        `${findingsFile}: line ${index + 1} is not a finding with a rule and a match`,
      );
    }
    if (!byRule.has(finding.rule)) byRule.set(finding.rule, new Map());
    const matches = byRule.get(finding.rule);
    if (!matches.has(finding.match)) matches.set(finding.match, String(finding.message ?? ""));
  }

  const selected = new Set(rules);
  for (const rule of selected) {
    if (!byRule.has(rule)) throw new KitError(`--rule ${rule}: the findings name no such rule`);
  }
  if (selected.size > 0) {
    if (typeof owner !== "string" || owner.trim() === "") {
      throw new KitError(
        "--owner is required: who removes the entries (a handle, team or address)",
      );
    }
    if (typeof reason !== "string" || reason.trim() === "") {
      throw new KitError("--reason must not be empty");
    }
    const day = typeof expires === "string" ? parseDay(expires) : null;
    const start = parseDay(today);
    if (day === null)
      throw new KitError("--expires is required: the entries' last valid day, YYYY-MM-DD");
    if (start === null) throw new KitError(`${today} is not a date (YYYY-MM-DD)`);
    const maxDays = Number.isInteger(manifest.allowlistMaxDays)
      ? manifest.allowlistMaxDays
      : DEFAULT_ALLOWLIST_MAX_DAYS;
    const ahead = Math.round((day - start) / DAY_MS);
    if (ahead < 0) throw new KitError(`--expires ${expires} is in the past`);
    if (ahead > maxDays) {
      throw new KitError(
        `--expires ${expires} is ${ahead} days ahead, and an entry may expire at most ${maxDays} days ahead (allowlistMaxDays)`,
      );
    }
  }

  const configured = manifest.allowlistsDir;
  const dir =
    typeof configured === "string" &&
    configured !== "" &&
    !/^[/\\]|^[A-Za-z]:|[*?{}[\]\\]/.test(configured) &&
    !configured.split("/").includes("..")
      ? configured.replace(/\/+$/, "")
      : DEFAULT_ALLOWLISTS_DIR;

  const summary = [];
  const actions = [];
  for (const rule of [...byRule.keys()].sort()) {
    const matches = byRule.get(rule);
    const target = `${dir}/${rule}.json`;
    assertNoLink(root, target);
    const have = readFileOrNull(abs(root, target));
    let document = { rule, entries: [] };
    if (have !== null) {
      document = readJson(abs(root, target), target);
      if (!isPlainObject(document) || document.rule !== rule || !Array.isArray(document.entries)) {
        throw new KitError(`${target} is not the allowlist of ${rule}`);
      }
    }
    const listed = new Set(
      document.entries.filter((entry) => isPlainObject(entry)).map((entry) => entry.match),
    );
    const fresh = [...matches.keys()].filter((match) => !listed.has(match));
    summary.push({
      rule,
      findings: matches.size,
      listed: matches.size - fresh.length,
      add: selected.has(rule) ? fresh.length : 0,
      selected: selected.has(rule),
    });
    if (!selected.has(rule) || fresh.length === 0) continue;
    const next = {
      ...document,
      entries: [...document.entries, ...fresh.map((match) => ({ match, reason, expires, owner }))],
    };
    actions.push({
      path: target,
      added: fresh.length,
      content: Buffer.from(`${JSON.stringify(next, null, 2)}\n`),
    });
  }
  const notes = Object.entries(ALLOWLIST_NOTES)
    .filter(([rule]) => byRule.has(rule))
    .map(([, note]) => note);
  return { root, summary, actions, notes };
}

/**
 * Writes the allowlists a plan holds.
 *
 * @param {ReturnType<typeof planAllowlists>} plan
 * @returns {string[]} The files written.
 */
export function applyAllowlists(plan) {
  const written = [];
  for (const action of plan.actions) {
    assertNoLink(plan.root, action.path);
    const file = abs(plan.root, action.path);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, action.content);
    written.push(action.path);
  }
  return written;
}
