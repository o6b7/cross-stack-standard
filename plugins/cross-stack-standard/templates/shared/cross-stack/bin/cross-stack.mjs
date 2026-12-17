// cross-stack-standard v0.2.0-dev.0
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Qusai Abdullah
//
// Project tool of the Cross-Stack Standard. The adopt skill copies it to
// .cross-stack/bin/cross-stack.mjs; the Standard's skills run it, and so can the project's own
// `check` scripts and CI (the kit's reusable CI workflows will, once they ship):
//
//   node .cross-stack/bin/cross-stack.mjs <command> [options]
//
// It is one file that uses Node.js built-ins only and never touches the network, so it runs in any
// project with Node.js >= 22.13 before (or without) installing dependencies. For the same reason it
// validates JSON with the small JSON Schema subset interpreter below rather than a schema library:
// a library would be a dependency. The schemas themselves are embedded at the end of the file,
// generated from the Standard's published schemas so there is one source.
//
// Besides the checks, `detect` prints the stacks it finds in a project as JSON (the adopt skill
// uses it), and `doctor` reports on the environment and on the project's adoption (the doctor
// skill explains its output). `doctor` starts a few local programs (`git`, `claude`, `php`,
// `composer`) to read their versions; it never installs anything.
//
// Exit codes: 0 clean, 1 check failed, 2 usage or internal error.

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** Exit codes shared by every command. */
export const EXIT = Object.freeze({ OK: 0, FAIL: 1, USAGE: 2 });

/** Project-relative location of the manifest. */
export const MANIFEST_PATH = ".cross-stack/standard.json";

/** Default project-relative directory of the allowlist files. */
export const DEFAULT_ALLOWLISTS_DIR = ".cross-stack/allowlists";

/** Default furthest expiry date of an allowlist entry, in days after today. */
export const DEFAULT_ALLOWLIST_MAX_DAYS = 365;

const RULE_ID = /^(?:BE|WEB|MOB|SEC|I18N|UI|PROC|CI)-[0-9]{3}$/;
const ISO_DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

/** A problem with how the tool was invoked (exit code 2). */
export class UsageError extends Error {}

// ---------------------------------------------------------------------------------------------
// JSON reading with line numbers
// ---------------------------------------------------------------------------------------------

/**
 * Parses JSON text and records the line of every value, so findings can point at a line.
 * A leading byte-order mark is ignored.
 *
 * @param {string} text
 * @returns {{ ok: true, value: unknown, lines: Map<string, number>, duplicates: Array<{pointer: string, line: number}> }
 *   | { ok: false, line: number, message: string }}
 */
export function parseJsonWithLines(text) {
  const source = text.startsWith("\uFEFF") ? text.slice(1) : text;
  let value;
  try {
    value = JSON.parse(source);
  } catch (error) {
    return { ok: false, ...describeJsonError(source, error) };
  }
  return { ok: true, value, ...locateJsonValues(source) };
}

function describeJsonError(source, error) {
  const raw = error instanceof Error ? error.message : String(error);
  const position = /at position (\d+)/.exec(raw);
  const line = position
    ? lineAt(source, Number(position[1]))
    : Math.max(1, source.split("\n").length - (source.endsWith("\n") ? 1 : 0));
  const message = raw.replace(/\s*in JSON at position \d+(?: \(line \d+ column \d+\))?/, "");
  return { line, message: `invalid JSON: ${message}` };
}

function lineAt(text, index) {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i += 1) if (text[i] === "\n") line += 1;
  return line;
}

/** Escapes one JSON Pointer reference token (RFC 6901). */
function pointerToken(key) {
  return String(key).replaceAll("~", "~0").replaceAll("/", "~1");
}

/**
 * Walks JSON text that JSON.parse accepted and maps each JSON Pointer to the line where its
 * value (or, for object members, its key) starts. Also reports duplicate object keys, which
 * JSON.parse silently collapses.
 */
function locateJsonValues(text) {
  const lines = new Map();
  const duplicates = [];
  let i = 0;
  let line = 1;

  const skipWhitespace = () => {
    while (i < text.length) {
      const c = text[i];
      if (c === "\n") line += 1;
      else if (c !== " " && c !== "\t" && c !== "\r") return;
      i += 1;
    }
  };
  const readString = () => {
    const start = i;
    i += 1;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i += 1;
    return JSON.parse(text.slice(start, i));
  };
  const readValue = (pointer) => {
    skipWhitespace();
    if (!lines.has(pointer)) lines.set(pointer, line);
    const c = text[i];
    if (c === "{" || c === "[") {
      const isObject = c === "{";
      const close = isObject ? "}" : "]";
      const seen = new Set();
      let index = 0;
      i += 1;
      skipWhitespace();
      if (text[i] === close) {
        i += 1;
        return;
      }
      for (;;) {
        skipWhitespace();
        let child;
        if (isObject) {
          const keyLine = line;
          const key = readString();
          child = `${pointer}/${pointerToken(key)}`;
          if (seen.has(key)) {
            // JSON.parse keeps the last occurrence, so the lines must describe that one.
            duplicates.push({ pointer: child, line: keyLine });
            for (const recorded of [...lines.keys()]) {
              if (recorded.startsWith(`${child}/`)) lines.delete(recorded);
            }
          }
          lines.set(child, keyLine);
          seen.add(key);
          skipWhitespace();
          i += 1; // the colon
        } else {
          child = `${pointer}/${index}`;
          index += 1;
        }
        readValue(child);
        skipWhitespace();
        const separator = text[i];
        i += 1;
        if (separator === close) return;
      }
    }
    if (c === '"') {
      readString();
      return;
    }
    while (i < text.length && !/[\s,\]}]/.test(text[i])) i += 1;
  };

  readValue("");
  return { lines, duplicates };
}

/** Line of the closest recorded ancestor of a JSON Pointer (1 when nothing matches). */
function lineOf(lines, pointer) {
  let current = pointer;
  for (;;) {
    if (lines.has(current)) return lines.get(current);
    if (current === "") return 1;
    current = current.slice(0, current.lastIndexOf("/"));
  }
}

// ---------------------------------------------------------------------------------------------
// JSON Schema subset
// ---------------------------------------------------------------------------------------------

const ANNOTATION_KEYWORDS = [
  "$schema",
  "$id",
  "$comment",
  "$defs",
  "title",
  "description",
  "default",
  "examples",
  "format",
];
const ASSERTION_KEYWORDS = [
  "$ref",
  "type",
  "enum",
  "const",
  "required",
  "properties",
  "additionalProperties",
  "dependentSchemas",
  "items",
  "minItems",
  "maxItems",
  "uniqueItems",
  "contains",
  "minLength",
  "pattern",
  "minimum",
  "maximum",
  "allOf",
  "anyOf",
  "not",
  "if",
  "then",
  "else",
];

/**
 * JSON Schema 2020-12 keywords this tool understands. `format` is an annotation only (as in most
 * validators by default); callers check formats they care about themselves.
 */
export const SUPPORTED_SCHEMA_KEYWORDS = Object.freeze([
  ...ANNOTATION_KEYWORDS,
  ...ASSERTION_KEYWORDS,
]);

const SUPPORTED = new Set(SUPPORTED_SCHEMA_KEYWORDS);
const SUBSCHEMA_MAP_KEYWORDS = ["properties", "dependentSchemas", "$defs"];
const SUBSCHEMA_LIST_KEYWORDS = ["allOf", "anyOf"];
const SUBSCHEMA_KEYWORDS = [
  "additionalProperties",
  "items",
  "contains",
  "not",
  "if",
  "then",
  "else",
];

/**
 * Throws when a schema uses a keyword or a `$ref` form this validator does not implement, so a
 * schema change can never be silently ignored.
 *
 * @param {unknown} schema
 * @param {string} [where] JSON Pointer of `schema` inside the root schema, for the message.
 */
export function assertSchemaSubset(schema, where = "#") {
  if (typeof schema === "boolean") return;
  if (!isPlainObject(schema)) throw new Error(`${where}: a schema must be an object or a boolean`);
  for (const [keyword, value] of Object.entries(schema)) {
    if (!SUPPORTED.has(keyword)) {
      throw new Error(`${where}: unsupported JSON Schema keyword "${keyword}"`);
    }
    if (keyword === "$ref" && !String(value).startsWith("#/")) {
      throw new Error(`${where}: only local "$ref" values ("#/...") are supported`);
    }
    if (SUBSCHEMA_MAP_KEYWORDS.includes(keyword)) {
      for (const [name, sub] of Object.entries(value)) {
        assertSchemaSubset(sub, `${where}/${keyword}/${pointerToken(name)}`);
      }
    } else if (SUBSCHEMA_LIST_KEYWORDS.includes(keyword)) {
      value.forEach((sub, index) => assertSchemaSubset(sub, `${where}/${keyword}/${index}`));
    } else if (SUBSCHEMA_KEYWORDS.includes(keyword)) {
      assertSchemaSubset(value, `${where}/${keyword}`);
    }
  }
}

/**
 * Validates `instance` against `schema` (the subset in SUPPORTED_SCHEMA_KEYWORDS).
 *
 * Each error has `pointer` (the instance location it is about), `at` (the location whose line
 * best shows it) and a readable `message`.
 *
 * @param {object|boolean} schema Root schema; local `$ref`s resolve against it.
 * @param {unknown} instance
 * @returns {Array<{pointer: string, at: string, message: string}>}
 */
export function validateAgainstSchema(schema, instance) {
  assertSchemaSubset(schema);
  const errors = [];
  validateNode(schema, instance, "", schema, errors);
  return errors;
}

function validateNode(schema, value, pointer, root, errors) {
  if (schema === true) return;
  if (schema === false) {
    errors.push({ pointer, at: pointer, message: "is not allowed here" });
    return;
  }
  if (schema.$ref !== undefined)
    validateNode(resolveRef(root, schema.$ref), value, pointer, root, errors);

  if (schema.type !== undefined && !matchesType(schema.type, value)) {
    errors.push({ pointer, at: pointer, message: `must be ${describeTypes(schema.type)}` });
    return;
  }
  if (schema.enum !== undefined && !schema.enum.some((option) => deepEqual(option, value))) {
    const options = schema.enum.map((option) => JSON.stringify(option)).join(", ");
    errors.push({ pointer, at: pointer, message: `must be one of ${options}` });
  }
  if (schema.const !== undefined && !deepEqual(schema.const, value)) {
    errors.push({ pointer, at: pointer, message: `must be ${JSON.stringify(schema.const)}` });
  }

  if (typeof value === "string") validateString(schema, value, pointer, errors);
  if (typeof value === "number") validateNumber(schema, value, pointer, errors);
  if (Array.isArray(value)) validateArray(schema, value, pointer, root, errors);
  if (isPlainObject(value)) validateObject(schema, value, pointer, root, errors);

  for (const sub of schema.allOf ?? []) validateNode(sub, value, pointer, root, errors);
  if (schema.anyOf !== undefined) validateAnyOf(schema.anyOf, value, pointer, root, errors);
  if (schema.not !== undefined && isValid(schema.not, value, root)) {
    const what = schema.not.description ? ` (${schema.not.description})` : "";
    errors.push({ pointer, at: pointer, message: `must not match the excluded form${what}` });
  }
  if (schema.if !== undefined) {
    const branch = isValid(schema.if, value, root) ? schema.then : schema.else;
    if (branch !== undefined) validateWithContext(branch, value, pointer, root, errors);
  }
}

function validateString(schema, value, pointer, errors) {
  if (schema.minLength !== undefined && [...value].length < schema.minLength) {
    const message =
      schema.minLength === 1
        ? "must not be empty"
        : `must be at least ${schema.minLength} characters`;
    errors.push({ pointer, at: pointer, message });
  }
  if (schema.pattern !== undefined && !new RegExp(schema.pattern, "u").test(value)) {
    if (value.trim() === "") {
      errors.push({ pointer, at: pointer, message: "must not be blank" });
    } else {
      const expected = schema.description ?? `It must match /${schema.pattern}/.`;
      errors.push({
        pointer,
        at: pointer,
        message: `${JSON.stringify(value)} is not valid: ${expected}`,
      });
    }
  }
}

function validateNumber(schema, value, pointer, errors) {
  if (schema.minimum !== undefined && value < schema.minimum) {
    errors.push({ pointer, at: pointer, message: `must be at least ${schema.minimum}` });
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    errors.push({ pointer, at: pointer, message: `must be at most ${schema.maximum}` });
  }
}

function validateArray(schema, value, pointer, root, errors) {
  const count = (n) => `${n} ${n === 1 ? "item" : "items"}`;
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    errors.push({ pointer, at: pointer, message: `must have at least ${count(schema.minItems)}` });
  }
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    errors.push({ pointer, at: pointer, message: `must have at most ${count(schema.maxItems)}` });
  }
  if (schema.uniqueItems === true) {
    const firstIndex = new Map();
    value.forEach((item, index) => {
      const key = canonicalJson(item);
      if (firstIndex.has(key)) {
        errors.push({
          pointer,
          at: `${pointer}/${index}`,
          message: `must not repeat ${JSON.stringify(item)} (items ${firstIndex.get(key)} and ${index})`,
        });
      } else {
        firstIndex.set(key, index);
      }
    });
  }
  if (schema.items !== undefined) {
    value.forEach((item, index) =>
      validateNode(schema.items, item, `${pointer}/${index}`, root, errors),
    );
  }
  if (
    schema.contains !== undefined &&
    !value.some((item) => isValid(schema.contains, item, root))
  ) {
    const wanted =
      schema.contains.const !== undefined
        ? JSON.stringify(schema.contains.const)
        : "an item that matches the expected form";
    errors.push({ pointer, at: pointer, message: `must include ${wanted}` });
  }
}

function validateObject(schema, value, pointer, root, errors) {
  for (const name of schema.required ?? []) {
    if (!Object.hasOwn(value, name)) {
      errors.push({ pointer, at: pointer, message: `missing required property "${name}"` });
    }
  }
  const properties = schema.properties ?? {};
  for (const [name, child] of Object.entries(value)) {
    const childPointer = `${pointer}/${pointerToken(name)}`;
    if (Object.hasOwn(properties, name)) {
      validateNode(properties[name], child, childPointer, root, errors);
    } else if (schema.additionalProperties === false) {
      errors.push({ pointer, at: childPointer, message: `unknown property "${name}"` });
    } else if (schema.additionalProperties !== undefined) {
      validateNode(schema.additionalProperties, child, childPointer, root, errors);
    }
  }
  for (const [name, dependent] of Object.entries(schema.dependentSchemas ?? {})) {
    if (Object.hasOwn(value, name)) validateWithContext(dependent, value, pointer, root, errors);
  }
}

function validateAnyOf(options, value, pointer, root, errors) {
  if (options.some((option) => isValid(option, value, root))) return;
  // Report the errors of the one option whose declared type fits the value; otherwise say which
  // types would have been accepted.
  const fitting = options.filter(
    (option) => option.type === undefined || matchesType(option.type, value),
  );
  if (fitting.length === 1) {
    validateNode(fitting[0], value, pointer, root, errors);
    return;
  }
  const types = options.map((option) => option.type).filter((type) => type !== undefined);
  const message =
    types.length === options.length
      ? `must be ${describeTypes(types.flat())}`
      : "does not match any of the allowed forms";
  errors.push({ pointer, at: pointer, message });
}

/** Validates a conditional subschema and appends its description to each error as context. */
function validateWithContext(schema, value, pointer, root, errors) {
  const inner = [];
  validateNode(schema, value, pointer, root, inner);
  const context = isPlainObject(schema) && schema.description ? ` (${schema.description})` : "";
  for (const error of inner) errors.push({ ...error, message: `${error.message}${context}` });
}

function isValid(schema, value, root) {
  const errors = [];
  validateNode(schema, value, "", root, errors);
  return errors.length === 0;
}

function resolveRef(root, ref) {
  let target = root;
  for (const token of ref.slice(2).split("/")) {
    const key = token.replaceAll("~1", "/").replaceAll("~0", "~");
    if (!isPlainObject(target) || !Object.hasOwn(target, key)) {
      throw new Error(`cannot resolve "$ref": ${ref}`);
    }
    target = target[key];
  }
  return target;
}

function matchesType(type, value) {
  const types = Array.isArray(type) ? type : [type];
  return types.some((name) => {
    switch (name) {
      case "object":
        return isPlainObject(value);
      case "array":
        return Array.isArray(value);
      case "string":
        return typeof value === "string";
      case "number":
        return typeof value === "number" && Number.isFinite(value);
      case "integer":
        return Number.isInteger(value);
      case "boolean":
        return typeof value === "boolean";
      case "null":
        return value === null;
      default:
        throw new Error(`unknown JSON Schema type "${name}"`);
    }
  });
}

function describeTypes(type) {
  const types = [...new Set(Array.isArray(type) ? type : [type])];
  const withArticle = types.map((name) => (/^[aeiou]/.test(name) ? `an ${name}` : `a ${name}`));
  return withArticle.join(" or ");
}

function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function deepEqual(a, b) {
  return canonicalJson(a) === canonicalJson(b);
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} Finding
 * @property {string} id    The check that produced it.
 * @property {string} path  Project-relative path with `/` separators.
 * @property {number} line  1-based line.
 * @property {string} message
 */

/**
 * @typedef {object} CheckResult
 * @property {Finding[]} findings
 * @property {string} summary  One line for people.
 * @property {object} [details] Extra machine-readable facts for --json.
 */

/**
 * Reads and parses a project JSON file. Returns findings instead of throwing for problems in the
 * file itself; `document` is null when there is no usable value.
 */
function readProjectJson(root, relativePath, checkId) {
  const absolute = path.join(root, ...relativePath.split("/"));
  let text;
  try {
    text = fs.readFileSync(absolute, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return { document: null, findings: [], missing: true };
    if (error.code === "EISDIR") {
      return {
        document: null,
        findings: [
          { id: checkId, path: relativePath, line: 1, message: "is a directory, not a file" },
        ],
      };
    }
    throw error;
  }
  const parsed = parseJsonWithLines(text);
  if (!parsed.ok) {
    return {
      document: null,
      findings: [{ id: checkId, path: relativePath, line: parsed.line, message: parsed.message }],
    };
  }
  const findings = parsed.duplicates.map((duplicate) => ({
    id: checkId,
    path: relativePath,
    line: duplicate.line,
    message: `${displayPointer(duplicate.pointer)}duplicate key; JSON keeps only the last value`,
  }));
  return { document: { value: parsed.value, lines: parsed.lines }, findings };
}

function displayPointer(pointer) {
  return pointer === "" ? "" : `${pointer}: `;
}

function toFinding(error, document, relativePath, checkId) {
  return {
    id: checkId,
    path: relativePath,
    line: lineOf(document.lines, error.at),
    message: `${displayPointer(error.pointer)}${error.message}`,
  };
}

function schemaFindings(schema, document, relativePath, checkId) {
  return validateAgainstSchema(schema, document.value).map((error) =>
    toFinding(error, document, relativePath, checkId),
  );
}

function sortFindings(findings) {
  return findings
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) =>
      a.finding.path === b.finding.path
        ? a.finding.line - b.finding.line || a.index - b.index
        : a.finding.path < b.finding.path
          ? -1
          : 1,
    )
    .map(({ finding }) => finding);
}

/** Sub-checks of check-standard-config, each run on its own with `check-standard-config <name>`. */
export const STANDARD_CONFIG_SUB_CHECKS = Object.freeze({
  schema:
    "The manifest is schema-valid and names a track root for every detected Laravel, web or mobile manifest.",
});

/**
 * check-standard-config: validates .cross-stack/standard.json against the manifest schema and
 * checks that it covers every stack in the project (each detected Laravel, web or mobile manifest
 * has its track declared and its directory named as a track root), then checks what the schema
 * cannot express: canonical locale tags, compilable command patterns, a `$schema` URL of the
 * recorded version, and a version no newer than this tool. The `schema` sub-check runs only the
 * first two parts and labels its findings `check-standard-config:schema`.
 *
 * @param {{ root: string, subCheck?: string | null }} options
 * @returns {CheckResult}
 */
export function checkStandardConfig({ root, subCheck = null }) {
  if (subCheck !== null && !Object.hasOwn(STANDARD_CONFIG_SUB_CHECKS, subCheck)) {
    const known = Object.keys(STANDARD_CONFIG_SUB_CHECKS).join(", ");
    throw new UsageError(
      `check-standard-config: unknown sub-check "${subCheck}" (known: ${known})`,
    );
  }
  // A sub-check labels its findings `<check>:<sub-check>`, the gate id the rule registry names.
  const id = subCheck === null ? "check-standard-config" : `check-standard-config:${subCheck}`;
  const read = readProjectJson(root, MANIFEST_PATH, id);
  if (read.missing) {
    return {
      findings: [
        {
          id,
          path: MANIFEST_PATH,
          line: 1,
          message: "manifest not found; run /cross-stack-standard:adopt to create it",
        },
      ],
      summary: `${id}: ${MANIFEST_PATH} is missing`,
    };
  }
  const findings = [...read.findings];
  if (read.document) {
    const schemaErrors = validateAgainstSchema(GENERATED.standardSchema, read.document.value);
    findings.push(
      ...schemaErrors.map((error) => toFinding(error, read.document, MANIFEST_PATH, id)),
    );
    const invalid = new Set(schemaErrors.flatMap((error) => [error.pointer, error.at]));
    findings.push(...trackCoverageFindings(root, read.document, invalid, id));
    if (subCheck === null) findings.push(...manifestSemanticFindings(read.document, invalid, id));
  }
  const sorted = sortFindings(findings);
  return {
    findings: sorted,
    summary:
      sorted.length === 0
        ? `${id}: ${MANIFEST_PATH} is valid`
        : `${id}: ${plural(sorted.length, "problem")} in ${MANIFEST_PATH}`,
  };
}

/**
 * The directories a track's `trackRoots` entry names, normalised (`./a/` is `a`, the project root
 * is `.`); a track without an entry uses the project root.
 */
function trackRootDirs(manifest, track) {
  const roots = isPlainObject(manifest.trackRoots) ? manifest.trackRoots : {};
  const value = Object.hasOwn(roots, track) ? roots[track] : ".";
  const list = Array.isArray(value) ? value : [value];
  return list
    .filter((entry) => typeof entry === "string")
    .map((entry) => entry.replace(/^(?:\.\/)+/, "").replace(/\/+$/, "") || ".");
}

/**
 * Coverage: every Laravel, web or mobile manifest that detection finds (see `detectTracks`) needs
 * its track in `tracks` and its directory named as a root of that track under `trackRoots`, so the
 * track's checks run where its code is. Fields that already failed the schema are skipped.
 */
function trackCoverageFindings(root, document, invalid, id) {
  const manifest = document.value;
  if (!isPlainObject(manifest) || invalid.has("") || invalid.has("/tracks")) return [];
  if (!Array.isArray(manifest.tracks)) return [];
  const findings = [];
  const add = (pointer, message) =>
    findings.push({ id, path: MANIFEST_PATH, line: lineOf(document.lines, pointer), message });
  const detection = detectTracks(root);
  if (detection.truncated !== null) {
    add(
      "",
      `the search for Laravel, web and mobile manifests stopped early (${
        { dirs: "too many directories", entries: "too many entries", time: "out of time" }[
          detection.truncated
        ]
      }), so a manifest beyond it is not checked; move generated or vendored directories out ` +
        "of the project, or into a directory the search skips",
    );
  }
  for (const track of detection.tracks) {
    const sources = detection.sources[track];
    if (!manifest.tracks.includes(track)) {
      add(
        "/tracks",
        `/tracks: ${sources[0]} is a ${track} manifest, but "tracks" does not list "${track}"; ` +
          `add it and name the manifest's directory under trackRoots.${track}`,
      );
      continue;
    }
    const pointer = `/trackRoots/${track}`;
    if (invalid.has("/trackRoots") || invalid.has(pointer)) continue;
    const roots = trackRootDirs(manifest, track);
    for (const source of sources) {
      const dir = path.posix.dirname(source);
      if (roots.includes(dir)) continue;
      add(
        pointer,
        `${pointer}: ${source} is a ${track} manifest, but trackRoots.${track} does not name ` +
          `its directory "${dir}"; add it, so the ${track} checks run there`,
      );
    }
  }
  return findings;
}

/** Checks the schema cannot express. Fields that already failed the schema are skipped. */
function manifestSemanticFindings(document, invalid, id) {
  const manifest = document.value;
  if (!isPlainObject(manifest)) return [];
  const findings = [];
  const add = (pointer, message) => {
    if (invalid.has(pointer)) return;
    findings.push({
      id,
      path: MANIFEST_PATH,
      line: lineOf(document.lines, pointer),
      message: `${displayPointer(pointer)}${message}`,
    });
  };

  if (Array.isArray(manifest.locales)) {
    manifest.locales.forEach((tag, index) => {
      if (typeof tag !== "string") return;
      let canonical;
      try {
        [canonical] = Intl.getCanonicalLocales(tag);
      } catch {
        add(`/locales/${index}`, `"${tag}" is not a valid BCP 47 language tag`);
        return;
      }
      if (canonical !== tag)
        add(`/locales/${index}`, `"${tag}" is not canonical; use "${canonical}"`);
    });
  }

  const commands = manifest.hooks?.preToolUse?.protectCommands;
  if (Array.isArray(commands)) {
    commands.forEach((pattern, index) => {
      if (typeof pattern !== "string") return;
      try {
        new RegExp(pattern, "u");
      } catch (error) {
        add(
          `/hooks/preToolUse/protectCommands/${index}`,
          `is not a valid regular expression: ${error.message}`,
        );
      }
    });
  }

  if (typeof manifest.version === "string" && !invalid.has("/version")) {
    // An older manifest is normal (fixtures, a pending upgrade); a newer one means the kit copy in
    // the project is stale or the version was edited by hand.
    if (compareVersions(manifest.version, GENERATED.version) > 0) {
      add(
        "/version",
        `the manifest records version ${manifest.version}, newer than this tool (${GENERATED.version}); ` +
          "run /cross-stack-standard:upgrade to bring the kit up to that version",
      );
    }
    const schemaVersion =
      typeof manifest.$schema === "string" ? /\/v([^/]+)\/plugins\//.exec(manifest.$schema) : null;
    if (schemaVersion && schemaVersion[1] !== manifest.version) {
      add(
        "/$schema",
        `points at the v${schemaVersion[1]} schema but "version" is ${manifest.version}`,
      );
    }
  }
  return findings;
}

/**
 * Compares two SemVer versions by precedence (build metadata ignored).
 *
 * @param {string} a
 * @param {string} b
 * @returns {number} Negative when a < b, 0 when equal, positive when a > b.
 */
export function compareVersions(a, b) {
  const parse = (version) => {
    const [core, prerelease] = version.split("+")[0].split(/-(.*)/s);
    return {
      core: core.split(".").map(Number),
      prerelease: prerelease ? prerelease.split(".") : [],
    };
  };
  const left = parse(a);
  const right = parse(b);
  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] !== right.core[i]) return left.core[i] - right.core[i];
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return right.prerelease.length - left.prerelease.length;
  }
  const numeric = /^[0-9]+$/;
  for (let i = 0; i < Math.max(left.prerelease.length, right.prerelease.length); i += 1) {
    const x = left.prerelease[i];
    const y = right.prerelease[i];
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    if (x === y) continue;
    if (numeric.test(x) && numeric.test(y)) return Number(x) - Number(y);
    if (numeric.test(x) !== numeric.test(y)) return numeric.test(x) ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/**
 * Today's date in UTC as YYYY-MM-DD.
 *
 * @returns {string}
 */
export function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

function isCalendarDate(text) {
  const match = ISO_DATE.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

/** Reads `allowlistMaxDays` from the manifest when it is usable; the default otherwise. */
function allowlistMaxDaysOf(root) {
  const absolute = path.join(root, ...MANIFEST_PATH.split("/"));
  try {
    const parsed = parseJsonWithLines(fs.readFileSync(absolute, "utf8"));
    const configured =
      parsed.ok && isPlainObject(parsed.value) ? parsed.value.allowlistMaxDays : undefined;
    if (
      configured !== undefined &&
      validateAgainstSchema(GENERATED.standardSchema.properties.allowlistMaxDays, configured)
        .length === 0
    ) {
      return configured;
    }
  } catch {
    // A missing or unreadable manifest is check-standard-config's finding, not this check's.
  }
  return DEFAULT_ALLOWLIST_MAX_DAYS;
}

/**
 * A calendar date plus a number of days, as YYYY-MM-DD (UTC).
 *
 * @param {string} date YYYY-MM-DD
 * @param {number} days
 * @returns {string}
 */
function addDays(date, days) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Reads `allowlistsDir` from the manifest when it is usable; the default otherwise. */
function allowlistsDirOf(root) {
  const absolute = path.join(root, ...MANIFEST_PATH.split("/"));
  try {
    const parsed = parseJsonWithLines(fs.readFileSync(absolute, "utf8"));
    const configured =
      parsed.ok && isPlainObject(parsed.value) ? parsed.value.allowlistsDir : undefined;
    if (
      typeof configured === "string" &&
      validateAgainstSchema(GENERATED.standardSchema.properties.allowlistsDir, configured)
        .length === 0
    ) {
      return configured.replace(/\/+$/, "");
    }
  } catch {
    // A missing or unreadable manifest is check-standard-config's finding, not this check's.
  }
  return DEFAULT_ALLOWLISTS_DIR;
}

/**
 * check-allowlists: validates every <allowlistsDir>/*.json against the allowlist schema, requires
 * the file name to be exactly `<RULE-ID>.json` (a regular file: a symbolic link or an upper-case
 * extension is a finding, because a gate that opens the canonical name could read it anyway), and
 * fails on expired entries (an entry is valid through its `expires` date, in UTC), on an expiry
 * date further ahead than `allowlistMaxDays` (default 365), and on duplicate `match` values.
 *
 * @param {{ root: string, today?: string }} options `today` (YYYY-MM-DD) defaults to the UTC date.
 * @returns {CheckResult}
 */
export function checkAllowlists({ root, today = todayUtc() }) {
  const id = "check-allowlists";
  const dir = allowlistsDirOf(root);
  const absoluteDir = path.join(root, ...dir.split("/"));
  const maxDays = allowlistMaxDaysOf(root);
  const horizon = addDays(today, maxDays);
  const findings = [];
  let names = [];
  try {
    for (const entry of fs.readdirSync(absoluteDir, { withFileTypes: true })) {
      if (!/\.json$/i.test(entry.name)) continue;
      const relativePath = `${dir}/${entry.name}`;
      const problem = (message) => findings.push({ id, path: relativePath, line: 1, message });
      if (entry.isSymbolicLink()) {
        problem(`${entry.name} is a symbolic link; an allowlist must be a regular file in ${dir}`);
        continue;
      }
      if (!entry.isFile()) {
        problem(`${entry.name} is not a regular file`);
        continue;
      }
      if (!entry.name.endsWith(".json")) {
        problem(`the file name must end in a lower-case .json, not ${entry.name}`);
        continue;
      }
      names.push(entry.name);
    }
    names = names.sort();
  } catch (error) {
    if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
  }

  let entryCount = 0;
  let expiredCount = 0;
  for (const name of names) {
    const relativePath = `${dir}/${name}`;
    const read = readProjectJson(root, relativePath, id);
    findings.push(...read.findings);
    if (!read.document) continue;
    const add = (pointer, message) =>
      findings.push({
        id,
        path: relativePath,
        line: lineOf(read.document.lines, pointer),
        message: `${displayPointer(pointer)}${message}`,
      });

    findings.push(...schemaFindings(GENERATED.allowlistSchema, read.document, relativePath, id));
    const allowlist = read.document.value;
    if (!isPlainObject(allowlist)) continue;

    const expectedRule = name.slice(0, -".json".length);
    if (!RULE_ID.test(expectedRule)) {
      add(
        "",
        `the file name must be <RULE-ID>.json (a track prefix and three digits), not ${name}`,
      );
    } else if (typeof allowlist.rule === "string" && allowlist.rule !== expectedRule) {
      add("/rule", `is "${allowlist.rule}" but the file is named ${name}`);
    }

    if (!Array.isArray(allowlist.entries)) continue;
    const seenMatches = new Map();
    allowlist.entries.forEach((entry, index) => {
      entryCount += 1;
      if (!isPlainObject(entry)) return;
      const pointer = `/entries/${index}`;
      if (typeof entry.match === "string" && entry.match !== "") {
        if (seenMatches.has(entry.match)) {
          add(`${pointer}/match`, `repeats the match of entry ${seenMatches.get(entry.match)}`);
        } else {
          seenMatches.set(entry.match, index);
        }
      }
      if (typeof entry.expires !== "string" || !ISO_DATE.test(entry.expires)) return;
      if (!isCalendarDate(entry.expires)) {
        add(`${pointer}/expires`, `"${entry.expires}" is not a calendar date`);
      } else if (entry.expires < today) {
        expiredCount += 1;
        add(
          `${pointer}/expires`,
          `entry for ${JSON.stringify(entry.match)} expired on ${entry.expires} (today is ${today}); ` +
            "fix the code and remove the entry, or renew it with a current reason",
        );
      } else if (entry.expires > horizon) {
        add(
          `${pointer}/expires`,
          `"${entry.expires}" is more than ${maxDays} days after today (${today}); set a date ` +
            `no later than ${horizon} and renew the entry with a current reason when it comes`,
        );
      }
    });
  }

  const sorted = sortFindings(findings);
  const scope = `${plural(names.length, "file")}, ${plural(entryCount, "entry", "entries")} in ${dir}`;
  return {
    findings: sorted,
    summary:
      sorted.length === 0
        ? `${id}: ${scope}; all valid`
        : `${id}: ${plural(sorted.length, "problem")} (${scope})`,
    details: {
      directory: dir,
      files: names.length,
      entries: entryCount,
      expired: expiredCount,
      today,
      maxDays,
    },
  };
}

function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

// ---------------------------------------------------------------------------------------------
// Track detection
// ---------------------------------------------------------------------------------------------
//
// The same heuristics as the plugin's SessionStart detector, reimplemented here because this file
// must run on its own inside a project, where the plugin's scripts are not available.

/** Tracks, in the order the manifest schema lists them. */
export const TRACKS = Object.freeze(["laravel", "web", "mobile"]);

/** Directory names the detection walk never enters. Names starting with a dot are skipped too. */
export const DETECT_PRUNED_DIRS = Object.freeze([
  "node_modules",
  "vendor",
  ".git",
  "dist",
  "build",
  ".next",
  ".expo",
  ".turbo",
  ".cache",
  "coverage",
]);

/**
 * Bounds of the detection walk. Depth, directory and entry caps match the SessionStart detector;
 * the time cap is larger because this runs on request, not at the start of every session.
 */
export const DETECT_LIMITS = Object.freeze({
  /** Deepest directory level scanned; the root is level 0. */
  maxDepth: 4,
  /** Directories read at most. */
  maxDirs: 2_000,
  /** Directory entries examined at most, in total (a safety net). */
  maxEntries: 100_000,
  /** Entries examined in any one directory; a huge flat directory cannot end the whole walk. */
  maxEntriesPerDir: 5_000,
  /** Elapsed time allowed, in milliseconds. */
  timeMs: 2_000,
  /** Largest manifest file parsed, in bytes. */
  maxManifestBytes: 1024 * 1024,
});

const DETECT_PRUNED = new Set(DETECT_PRUNED_DIRS);
const MOBILE_PACKAGES = ["expo", "expo-router", "react-native"];
const WEB_PACKAGES = ["next", "react"];
const DEPENDENCY_BLOCKS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
];

function hasAnyPackage(blocks, names) {
  return blocks.some((block) => names.some((name) => Object.hasOwn(block, name)));
}

/**
 * The track a parsed `package.json` indicates: `mobile` when any dependency block names `expo`,
 * `expo-router` or `react-native` (every Expo app also depends on React, so it is not counted as
 * web), otherwise `web` when one names `next` or `react`, otherwise null.
 *
 * @param {unknown} pkg
 * @returns {"mobile" | "web" | null}
 */
export function trackFromPackageJson(pkg) {
  if (!isPlainObject(pkg)) return null;
  const blocks = DEPENDENCY_BLOCKS.map((name) => pkg[name]).filter(isPlainObject);
  if (hasAnyPackage(blocks, MOBILE_PACKAGES)) return "mobile";
  if (hasAnyPackage(blocks, WEB_PACKAGES)) return "web";
  return null;
}

/**
 * The track a parsed `composer.json` indicates: `laravel` when `require` or `require-dev` names
 * `laravel/framework`, otherwise null.
 *
 * @param {unknown} composer
 * @returns {"laravel" | null}
 */
export function trackFromComposerJson(composer) {
  if (!isPlainObject(composer)) return null;
  const blocks = [composer.require, composer["require-dev"]].filter(isPlainObject);
  return hasAnyPackage(blocks, ["laravel/framework"]) ? "laravel" : null;
}

function usesNext(pkg) {
  const blocks = DEPENDENCY_BLOCKS.map((name) => pkg[name]).filter(isPlainObject);
  return hasAnyPackage(blocks, ["next"]);
}

/** Reads a small file as UTF-8; null when it is missing, unreadable or larger than `maxBytes`. */
function readSmallText(file, maxBytes) {
  try {
    if (fs.statSync(file).size > maxBytes) return null;
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
}

function relativeToRoot(root, file) {
  return path.relative(root, file).split(path.sep).join("/");
}

/**
 * @typedef {object} Detection
 * @property {string[]} tracks  Detected tracks, in schema order.
 * @property {Record<string, string[]>} sources  Root-relative manifest paths per track (`/`).
 * @property {"next" | "react-spa" | null} webProfile  `next` when a web package depends on Next.js,
 *   `react-spa` when web was found without it, null without a web track.
 * @property {null | "dirs" | "entries" | "time"} truncated  Why the walk stopped early, if it did.
 * @property {number} dirs  Directories read.
 * @property {number} entries  Directory entries examined.
 */

/**
 * Walks the project breadth-first and reports every track it finds, so a Laravel API next to a
 * Next.js app reports both. Directories in {@link DETECT_PRUNED_DIRS}, directories whose name
 * starts with a dot and symbolic links are not entered; the walk stops at the caps in
 * {@link DETECT_LIMITS} and says why.
 *
 * @param {string} root  Absolute project directory.
 * @param {Partial<typeof DETECT_LIMITS>} [limits]
 * @param {() => number} [now]  Clock in milliseconds (tests pass their own).
 * @returns {Detection}
 */
export function detectTracks(root, limits = {}, now = () => Date.now()) {
  const bounds = { ...DETECT_LIMITS, ...limits };
  const started = now();
  /** @type {Record<string, string[]>} */
  const sources = Object.fromEntries(TRACKS.map((track) => [track, []]));
  let nextFound = false;
  let dirs = 0;
  let entries = 0;
  let truncated = null;
  const queue = [{ dir: root, depth: 0 }];

  walk: for (let head = 0; head < queue.length; head += 1) {
    if (dirs >= bounds.maxDirs) {
      truncated = "dirs";
      break;
    }
    if (now() - started > bounds.timeMs) {
      truncated = "time";
      break;
    }
    const { dir, depth } = queue[head];
    let listing;
    try {
      listing = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    listing.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    if (listing.length > bounds.maxEntriesPerDir)
      listing = listing.slice(0, bounds.maxEntriesPerDir);
    dirs += 1;
    for (const entry of listing) {
      entries += 1;
      if (entries > bounds.maxEntries) {
        truncated = "entries";
        break walk;
      }
      const { name } = entry;
      if (entry.isDirectory()) {
        if (depth < bounds.maxDepth && !DETECT_PRUNED.has(name) && !name.startsWith(".")) {
          queue.push({ dir: path.join(dir, name), depth: depth + 1 });
        }
        continue;
      }
      if ((name !== "composer.json" && name !== "package.json") || !entry.isFile()) continue;
      const file = path.join(dir, name);
      const text = readSmallText(file, bounds.maxManifestBytes);
      if (text === null) continue;
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch {
        continue;
      }
      const track =
        name === "composer.json" ? trackFromComposerJson(parsed) : trackFromPackageJson(parsed);
      if (track === null) continue;
      sources[track].push(relativeToRoot(root, file));
      if (track === "web" && usesNext(parsed)) nextFound = true;
    }
  }

  const tracks = TRACKS.filter((track) => sources[track].length > 0);
  const webProfile = !tracks.includes("web") ? null : nextFound ? "next" : "react-spa";
  return { tracks, sources, webProfile, truncated, dirs, entries };
}

/**
 * Tracks a manifest declares, read without the schema (null when the manifest is missing, is not
 * JSON or declares no known track). check-standard-config reports what is wrong with it.
 *
 * @param {string} root
 * @returns {string[] | null}
 */
function declaredTracks(root) {
  const text = readSmallText(path.join(root, ...MANIFEST_PATH.split("/")), 1024 * 1024);
  if (text === null) return null;
  const parsed = parseJsonWithLines(text);
  if (!parsed.ok || !isPlainObject(parsed.value) || !Array.isArray(parsed.value.tracks)) {
    return null;
  }
  const tracks = TRACKS.filter((track) => parsed.value.tracks.includes(track));
  return tracks.length > 0 ? tracks : null;
}

/**
 * The `detect` command: tracks found in the project files, and those the manifest declares.
 *
 * @param {{ root: string }} options
 * @returns {object} The JSON report.
 */
export function detectReport({ root }) {
  const detection = detectTracks(root);
  return {
    tool: "cross-stack-standard",
    version: GENERATED.version,
    command: "detect",
    tracks: detection.tracks,
    sources: detection.sources,
    webProfile: detection.webProfile,
    truncated: detection.truncated,
    manifest: { path: MANIFEST_PATH, tracks: declaredTracks(root) },
  };
}

// ---------------------------------------------------------------------------------------------
// Next.js security floor
// ---------------------------------------------------------------------------------------------
//
// SEC-045: a project that depends on Next.js resolves it at or above the lowest patched release of
// its major line. The floors are the Standard's schemas/security-floors.json, embedded in the
// generated block. Two things decide the installed version, and the check reads both: the
// lockfile, which a frozen install (npm ci) installs exactly, and the range package.json declares,
// which an install that rewrites the lockfile resolves again. Every release the range allows must
// meet the floor, so neither kind of install can land below it.

/** Lockfiles the floor check reads, in the order it reports them. */
export const LOCKFILES = Object.freeze([
  "package-lock.json",
  "npm-shrinkwrap.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lock",
  "bun.lockb",
]);

/** Largest lockfile the floor check reads, in bytes. */
const MAX_LOCKFILE_BYTES = 64 * 1024 * 1024;

/** Dependency blocks that install `next`; a package that only peers on it installs nothing. */
const INSTALLING_BLOCKS = ["dependencies", "devDependencies", "optionalDependencies"];

const RELEASE_VERSION = /^\d+\.\d+\.\d+$/;
const PRERELEASE_VERSION = /^\d+\.\d+\.\d+-[0-9A-Za-z.-]+$/;

/** A registry tarball of next, as npm and Yarn 1 record it in `resolved`. */
const NEXT_TARBALL = /\/next\/-\/next-[^/]+\.tgz(?:[?#].*)?$/;

/**
 * One `next` entry of a lockfile: the version it resolves and the line of the entry. `alias`
 * names the package an alias installs under the name `next`; `from` is a source other than a
 * registry release (a Git repository, a tarball URL, a local directory).
 *
 * @typedef {{ version: string, line: number, alias?: string, from?: string }} LockedNext
 * @typedef {{ versions: LockedNext[] } | { error: string, line: number }} LockRead
 */

function stripBom(text) {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function textLines(text) {
  return stripBom(text).split(/\r?\n/);
}

/**
 * The `next` entries of an npm lockfile (package-lock.json or npm-shrinkwrap.json): the
 * `node_modules/next` packages of lockfileVersion 2 and 3, or the nested `dependencies` of
 * lockfileVersion 1.
 *
 * @param {string} text
 * @returns {LockRead}
 */
export function npmLockNextVersions(text) {
  const source = stripBom(text);
  let lock;
  try {
    lock = JSON.parse(source);
  } catch (error) {
    const { line, message } = describeJsonError(source, error);
    return { error: message, line };
  }
  const lines = textLines(source);
  const versions = [];
  if (isPlainObject(lock?.packages)) {
    const lineOfKey = new Map();
    lines.forEach((line, index) => {
      const key = /^\s*"([^"]*node_modules\/next)"\s*:/.exec(line)?.[1];
      if (key !== undefined && !lineOfKey.has(key)) lineOfKey.set(key, index + 1);
    });
    for (const [key, entry] of Object.entries(lock.packages)) {
      if (!/(?:^|\/)node_modules\/next$/.test(key) || !isPlainObject(entry)) continue;
      const line = lineOfKey.get(key) ?? 1;
      const version = typeof entry.version === "string" ? entry.version : "";
      const resolved = typeof entry.resolved === "string" ? entry.resolved : null;
      if (typeof entry.name === "string" && entry.name !== "next") {
        versions.push({ version, line, alias: entry.name });
      } else if (entry.link === true) {
        versions.push({ version, line, from: resolved ?? "a linked directory" });
      } else if (resolved !== null && !NEXT_TARBALL.test(resolved)) {
        versions.push({ version, line, from: resolved });
      } else {
        versions.push({ version, line });
      }
    }
  } else if (isPlainObject(lock?.dependencies)) {
    // lockfileVersion 1 nests `dependencies` objects keyed by package name; a depth-first walk
    // meets the `next` entries in the order they appear in the text. A Git or file dependency
    // records its source as the version, which is then not a release.
    const entryLines = [];
    lines.forEach((line, index) => {
      if (/^\s*"next"\s*:\s*\{/.test(line)) entryLines.push(index + 1);
    });
    let seen = 0;
    const visit = (dependencies) => {
      for (const [name, entry] of Object.entries(dependencies)) {
        if (!isPlainObject(entry)) continue;
        if (name === "next") {
          const line = entryLines[seen] ?? 1;
          seen += 1;
          const version = typeof entry.version === "string" ? entry.version : "";
          const alias = /^npm:((?:@[^/@]+\/)?[^@/]+)@(.+)$/.exec(version);
          if (alias === null) versions.push({ version, line });
          else if (alias[1] === "next") versions.push({ version: alias[2], line });
          else versions.push({ version: alias[2], line, alias: alias[1] });
        }
        if (isPlainObject(entry.dependencies)) visit(entry.dependencies);
      }
    };
    visit(lock.dependencies);
  }
  return { versions };
}

/**
 * The `next` entries of a pnpm-lock.yaml: the `next@…` keys of its `packages` and `snapshots`
 * sections (`/next@…` and `/next/…` in older lockfile versions), including a snapshot written on
 * one line as `next@…: {}`. A key that names no release, such as a Git tarball, keeps its text
 * as the version.
 *
 * @param {string} text
 * @returns {LockRead}
 */
export function pnpmLockNextVersions(text) {
  const versions = [];
  let section = null;
  textLines(text).forEach((line, index) => {
    const top = /^([A-Za-z][\w-]*):/.exec(line);
    if (top) {
      section = top[1];
      return;
    }
    if (section !== "packages" && section !== "snapshots") return;
    const key = /^ {2}(['"]?)\/?next[@/](.+?)\1:(?:\s+\{\})?\s*$/.exec(line);
    if (key === null) return;
    const release = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?=[(_]|$)/.exec(key[2]);
    versions.push({ version: release === null ? key[2] : release[0], line: index + 1 });
  });
  return { versions };
}

/** What a yarn.lock descriptor after `next@` installs: next itself, an alias, or another source. */
function yarnDescriptorKind(range) {
  const alias = /^npm:((?:@[^/@]+\/)?[^@/]+)@/.exec(range);
  if (alias !== null)
    return alias[1] === "next" ? { kind: "next" } : { kind: "alias", name: alias[1] };
  if (range.startsWith("npm:") || range.startsWith("patch:next@npm%3A") || !/[:/]/.test(range)) {
    return { kind: "next" };
  }
  return { kind: "from", source: range };
}

/**
 * The `next` entries of a yarn.lock (Yarn 1 and Yarn Berry): the `version` line of every entry
 * whose header names a `next@` descriptor. A registry range, a dist-tag and a Yarn patch of a
 * registry release are next itself; `next@npm:<package>@<range>` is an alias; any other protocol
 * or URL is another source.
 *
 * @param {string} text
 * @returns {LockRead}
 */
export function yarnLockNextVersions(text) {
  const versions = [];
  let entry = null;
  const finish = () => {
    if (entry?.version !== undefined) {
      const { kind } = entry;
      versions.push({
        version: entry.version,
        line: entry.line,
        ...(kind.kind === "alias" ? { alias: kind.name } : {}),
        ...(kind.kind === "from" ? { from: kind.source } : {}),
      });
    }
    entry = null;
  };
  textLines(text).forEach((line, index) => {
    if (line.trim() === "" || line.startsWith("#")) return;
    if (!/^\s/.test(line)) {
      finish();
      const kinds = line
        .replace(/:\s*$/, "")
        .split(/,\s*/)
        .map((descriptor) => descriptor.trim().replace(/^"|"$/g, ""))
        .filter((descriptor) => descriptor.startsWith("next@"))
        .map((descriptor) => yarnDescriptorKind(descriptor.slice("next@".length)));
      if (kinds.length > 0) {
        entry = { kind: kinds.find((kind) => kind.kind === "next") ?? kinds[0], line: index + 1 };
      }
      return;
    }
    if (entry === null || entry.version !== undefined) return;
    const match = /^\s+version:?\s+"?([^"\s]+)"?\s*$/.exec(line);
    if (match) {
      entry.version = match[1];
      entry.line = index + 1;
    }
  });
  finish();
  return { versions };
}

/**
 * The `next` entries of a text bun.lock: its `packages` entries `"next": ["next@…", …]`,
 * workspace-scoped keys (`"<workspace>/next"`) included. A scoped package whose name ends in
 * `/next` is another package.
 *
 * @param {string} text
 * @returns {LockRead}
 */
export function bunLockNextVersions(text) {
  const versions = [];
  textLines(text).forEach((line, index) => {
    const match = /^\s*"((?:[^"]*\/)?)next"\s*:\s*\[\s*"((?:@[^@"/]+\/)?[^@"]+)@([^"]*)"/.exec(
      line,
    );
    if (match === null || /^@[^/]+\/$/.test(match[1])) return;
    const [, , name, version] = match;
    versions.push({ version, line: index + 1, ...(name === "next" ? {} : { alias: name }) });
  });
  return { versions };
}

/** Floor majors in ascending order and the floor of the newest one. */
function floorLines(floors) {
  const majors = Object.keys(floors)
    .map(Number)
    .sort((a, b) => a - b);
  return { majors, newest: majors.length === 0 ? null : floors[String(majors.at(-1))] };
}

/**
 * What the floor says about one resolved version: null when it passes, else the problem. The
 * floors name the lines the Standard supports: a release on a line newer than every floor passes
 * (the data predates it); one on an older line, or between floors, fails. A prerelease fails: a
 * canary of a later minor can predate the fix, and the floors name releases only.
 *
 * @param {string} version
 * @param {Record<string, string>} floors  Lowest patched release per major, keyed by the major.
 * @returns {string | null}
 */
export function nextFloorProblem(version, floors) {
  const { majors, newest } = floorLines(floors);
  if (newest === null) return null;
  const major = Number(version.split(".")[0]);
  const floor = floors[String(major)] ?? newest;
  if (PRERELEASE_VERSION.test(version)) {
    return `next ${version} is a prerelease, which the security floor does not cover; pin a release at or above ${floor}`;
  }
  if (!RELEASE_VERSION.test(version)) {
    return `next resolves to "${version}", which is not a release version, so the security floor cannot be checked; pin a release at or above ${floor}`;
  }
  if (Object.hasOwn(floors, String(major))) {
    if (compareVersions(version, floor) >= 0) return null;
    return `next ${version} is below the security floor ${floor} for Next.js ${major}.x; upgrade next to ${floor} or later`;
  }
  if (major > majors.at(-1)) return null;
  return `next ${version} is on Next.js ${major}.x, which the Standard does not support; upgrade next to ${newest} or later`;
}

/** The problem with one lockfile entry, or null. */
function lockedNextProblem(locked, floors) {
  if (locked.alias !== undefined) {
    return `installs ${locked.alias}@${locked.version} under the name next, so the security floor cannot be checked; depend on next itself`;
  }
  if (locked.from !== undefined) {
    return `installs next from ${locked.from}, not from a registry release, so the security floor cannot be checked; depend on a release of next`;
  }
  return nextFloorProblem(locked.version, floors);
}

// Version ranges, as npm reads them (https://docs.npmjs.com/cli/v11/using-npm/semver), reduced
// to the releases they allow. A release is [major, minor, patch]; an interval has a `lo` bound
// and a `hi` bound (null when unbounded), each inclusive or not.

const PARTIAL_VERSION =
  /^v?(\*|x|X|0|[1-9]\d*)(?:\.(\*|x|X|0|[1-9]\d*)(?:\.(\*|x|X|0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?)?)?$/;

function compareReleases(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** The first release after the span of a partial version: [16, 4] at 1 is 16.5.0. */
function bumpPart(parts, index) {
  const release = [0, 0, 0];
  for (let i = 0; i < index; i += 1) release[i] = parts[i];
  release[index] = parts[index] + 1;
  return release;
}

/** `16`, `16.4`, `16.4.x` or `16.4.5`: the numbers before the first wildcard. */
function parsePartialVersion(text) {
  const match = PARTIAL_VERSION.exec(text);
  if (match === null) return null;
  const parts = [];
  for (const part of match.slice(1, 4)) {
    if (part === undefined || /^[*xX]$/.test(part)) break;
    parts.push(Number(part));
  }
  return { parts, prerelease: match[4] !== undefined };
}

/** The bounds one comparator sets: `{ lo?, hi? }`, or null when it allows nothing (`<*`). */
function comparatorBounds(operator, parts) {
  const n = parts.length;
  const at = [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
  const from = { at, inclusive: true };
  if (n === 0) return operator === "<" || operator === ">" ? null : {};
  const after = { at: bumpPart(parts, n - 1), inclusive: false };
  switch (operator) {
    case "":
    case "=":
      return { lo: from, hi: n === 3 ? { at, inclusive: true } : after };
    case ">=":
      return { lo: from };
    case ">":
      return { lo: n === 3 ? { at, inclusive: false } : { at: after.at, inclusive: true } };
    case "<":
      return { hi: { at, inclusive: false } };
    case "<=":
      return { hi: n === 3 ? { at, inclusive: true } : after };
    case "~":
    case "~>":
      return { lo: from, hi: { at: bumpPart(parts, n === 1 ? 0 : 1), inclusive: false } };
    default: {
      // "^" allows changes that keep the left-most non-zero part (the last part when all are 0).
      const index = parts.findIndex((part) => part !== 0);
      return {
        lo: from,
        hi: { at: bumpPart(parts, index === -1 ? n - 1 : index), inclusive: false },
      };
    }
  }
}

/**
 * The intervals a range allows, one per `||` alternative that allows anything, and whether any
 * comparator names a prerelease; null when the text is not a range (a dist-tag, a protocol, a
 * URL or a typo).
 */
function parseVersionRange(range) {
  const intervals = [];
  let prerelease = false;
  for (const alternative of range.split("||").map((part) => part.trim())) {
    const comparators = [];
    const hyphen = /^(\S+)\s+-\s+(\S+)$/.exec(alternative);
    if (hyphen) {
      const first = parsePartialVersion(hyphen[1]);
      const last = parsePartialVersion(hyphen[2]);
      if (first === null || last === null) return null;
      comparators.push([">=", first], ["<=", last]);
    } else if (alternative !== "") {
      for (const token of alternative.replace(/(<=|>=|~>|[<>=~^])\s+/g, "$1").split(/\s+/)) {
        const [, operator = "", version] = /^(<=|>=|~>|[<>=~^])?(.*)$/.exec(token);
        const partial = parsePartialVersion(version);
        if (partial === null) return null;
        comparators.push([operator, partial]);
      }
    }
    let lo = { at: [0, 0, 0], inclusive: true };
    let hi = null;
    let empty = false;
    for (const [operator, partial] of comparators) {
      prerelease ||= partial.prerelease;
      const bounds = comparatorBounds(operator, partial.parts);
      if (bounds === null) {
        empty = true;
        continue;
      }
      if (bounds.lo) {
        const order = compareReleases(bounds.lo.at, lo.at);
        if (order > 0 || (order === 0 && !bounds.lo.inclusive)) lo = bounds.lo;
      }
      if (bounds.hi) {
        const order = hi === null ? -1 : compareReleases(bounds.hi.at, hi.at);
        if (order < 0 || (order === 0 && !bounds.hi.inclusive)) hi = bounds.hi;
      }
    }
    if (!empty) intervals.push({ lo, hi });
  }
  return { intervals, prerelease };
}

function allowsRelease(interval, release) {
  const low = compareReleases(release, interval.lo.at);
  if (low < 0 || (low === 0 && !interval.lo.inclusive)) return false;
  if (interval.hi === null) return true;
  const high = compareReleases(release, interval.hi.at);
  return high < 0 || (high === 0 && interval.hi.inclusive);
}

/**
 * The lowest release an interval allows below the floor of its major line, or on an older line
 * the floors do not name, or null when every release it allows meets the floor.
 */
function lowestReleaseBelowFloor(interval, floors, majors) {
  const { at, inclusive } = interval.lo;
  const lowest = inclusive ? at : [at[0], at[1], at[2] + 1];
  for (let major = lowest[0]; major <= majors.at(-1); major += 1) {
    const release = major === lowest[0] ? lowest : [major, 0, 0];
    if (!allowsRelease(interval, release)) return null;
    const floor = floors[String(major)];
    if (floor === undefined || compareReleases(release, floor.split(".").map(Number)) < 0) {
      return { release: release.join("."), major, floor: floor ?? null };
    }
  }
  return null;
}

/**
 * What the floor says about the `next` range a package.json declares: null when every release
 * the range allows meets the floor of its major line, else the problem. A dist-tag, an alias of
 * another package, a protocol and a URL are left to the lockfile, which records what they
 * installed; `npm:next@<range>` is read as `<range>`.
 *
 * @param {string} spec
 * @param {Record<string, string>} floors
 * @returns {string | null}
 */
export function nextRangeProblem(spec, floors) {
  const { majors, newest } = floorLines(floors);
  if (newest === null) return null;
  const trimmed = spec.trim();
  const range = trimmed.startsWith("npm:next@") ? trimmed.slice("npm:next@".length) : trimmed;
  const parsed = parseVersionRange(range);
  if (parsed === null) {
    if (/^[A-Za-z][0-9A-Za-z._-]*$/.test(range) || /[:/#]/.test(range)) return null;
    return `declares next "${spec}", which is not a version range this check can read; declare a release at or above ${newest}, or a range that starts there`;
  }
  if (parsed.prerelease) {
    return `declares next "${spec}", which allows prereleases, which the security floor does not cover; declare a release at or above ${newest}`;
  }
  for (const interval of parsed.intervals) {
    const below = lowestReleaseBelowFloor(interval, floors, majors);
    if (below === null) continue;
    // An exact pin names the one release it allows; a range names the lowest one below the floor.
    const pinned = parsed.intervals.length === 1 && allowsOnly(interval, below.release);
    const declared = pinned
      ? `declares next ${below.release}`
      : `declares next "${spec}", which allows ${below.release}`;
    const raise = pinned ? "raise it" : "raise its lowest version";
    return below.floor === null
      ? `${declared}, on Next.js ${below.major}.x, which the Standard does not support; ${raise} to ${newest} or later`
      : `${declared}, below the security floor ${below.floor} for Next.js ${below.major}.x; ${raise} to ${below.floor} or later`;
  }
  return null;
}

/** True when an interval allows exactly one release, `release` (`16.4.4` or `=16.4.4`). */
function allowsOnly(interval, release) {
  return (
    interval.hi !== null &&
    interval.lo.inclusive &&
    interval.hi.inclusive &&
    compareReleases(interval.lo.at, interval.hi.at) === 0 &&
    interval.lo.at.join(".") === release
  );
}

/** Reads one lockfile and returns its `next` entries, or why it cannot be read. */
function readLockfile(root, relativePath) {
  const name = path.posix.basename(relativePath);
  const absolute = path.join(root, ...relativePath.split("/"));
  if (name === "bun.lockb") {
    return {
      error:
        "is a binary lockfile, so its resolved next version cannot be read; save a text " +
        "lockfile with bun install --save-text-lockfile",
      line: 1,
    };
  }
  let text;
  try {
    if (fs.statSync(absolute).size > MAX_LOCKFILE_BYTES) {
      return {
        error: `is larger than ${MAX_LOCKFILE_BYTES / 1024 / 1024} MB, the most this check reads`,
        line: 1,
      };
    }
    text = fs.readFileSync(absolute, "utf8");
  } catch (error) {
    return { error: `cannot be read (${error.code ?? error.message})`, line: 1 };
  }
  if (name === "pnpm-lock.yaml") return pnpmLockNextVersions(text);
  if (name === "yarn.lock") return yarnLockNextVersions(text);
  if (name === "bun.lock") return bunLockNextVersions(text);
  return npmLockNextVersions(text);
}

/**
 * The `next` specs a package.json declares, with the JSON Pointer of each: its installing
 * dependency blocks and the overrides npm, pnpm and Yarn apply (`overrides`, `pnpm.overrides`,
 * `resolutions`). npm's `$next` refers back to the dependency's own spec and adds nothing.
 */
function declaredNextSpecs(pkg) {
  const specs = [];
  const add = (pointer, spec) => {
    if (typeof spec === "string" && !spec.startsWith("$")) specs.push({ pointer, spec });
  };
  for (const block of INSTALLING_BLOCKS) {
    if (isPlainObject(pkg[block])) add(`/${block}/next`, pkg[block].next);
  }
  const npmOverride = isPlainObject(pkg.overrides) ? pkg.overrides.next : undefined;
  if (isPlainObject(npmOverride)) add("/overrides/next/.", npmOverride["."]);
  else add("/overrides/next", npmOverride);
  if (isPlainObject(pkg.pnpm) && isPlainObject(pkg.pnpm.overrides)) {
    add("/pnpm/overrides/next", pkg.pnpm.overrides.next);
  }
  if (isPlainObject(pkg.resolutions)) {
    for (const key of ["next", "**/next"]) {
      add(`/resolutions/${pointerToken(key)}`, pkg.resolutions[key]);
    }
  }
  return specs;
}

/**
 * The packages that depend on Next.js: every web manifest detection finds, and the package.json
 * of every declared web track root. `installs` is false for a package that names next only under
 * peerDependencies, such as a shared library; `declared` lists the specs it declares.
 */
function nextPackages(root) {
  const detection = detectTracks(root);
  const candidates = new Set(detection.sources.web);
  const manifestText = readSmallText(path.join(root, ...MANIFEST_PATH.split("/")), 1024 * 1024);
  const manifest = manifestText === null ? null : parseJsonWithLines(manifestText);
  if (manifest?.ok && isPlainObject(manifest.value) && Array.isArray(manifest.value.tracks)) {
    if (manifest.value.tracks.includes("web")) {
      for (const dir of trackRootDirs(manifest.value, "web")) {
        if (isSafeProjectDir(dir)) {
          candidates.add(dir === "." ? "package.json" : `${dir}/package.json`);
        }
      }
    }
  }
  const packages = [];
  for (const packageJson of [...candidates].sort()) {
    const text = readSmallText(
      path.join(root, ...packageJson.split("/")),
      DETECT_LIMITS.maxManifestBytes,
    );
    if (text === null) continue;
    const parsed = parseJsonWithLines(text);
    if (!parsed.ok || !isPlainObject(parsed.value) || !usesNext(parsed.value)) continue;
    const pkg = parsed.value;
    const block =
      INSTALLING_BLOCKS.find(
        (name) => isPlainObject(pkg[name]) && Object.hasOwn(pkg[name], "next"),
      ) ?? null;
    packages.push({
      packageJson,
      dir: path.posix.dirname(packageJson),
      line: lineOf(parsed.lines, `/${block ?? "peerDependencies"}/next`),
      installs: block !== null,
      declared: declaredNextSpecs(pkg).map(({ pointer, spec }) => ({
        spec,
        line: lineOf(parsed.lines, pointer),
      })),
    });
  }
  return { packages, truncated: detection.truncated };
}

function isSafeProjectDir(dir) {
  return dir === "." || (!path.posix.isAbsolute(dir) && !dir.split("/").includes(".."));
}

/** The lockfiles nearest to a package: those in its directory, else in the closest parent. */
function nearestLockfiles(root, dir) {
  let current = dir;
  for (;;) {
    const found = LOCKFILES.map((name) => (current === "." ? name : `${current}/${name}`)).filter(
      (relativePath) => {
        try {
          return fs.statSync(path.join(root, ...relativePath.split("/"))).isFile();
        } catch {
          return false;
        }
      },
    );
    if (found.length > 0 || current === ".") return found;
    current = path.posix.dirname(current);
  }
}

/**
 * check-next-floor (SEC-045): every package that installs Next.js declares a `next` range whose
 * every release meets the lowest patched release of its major line, and every lockfile that
 * serves it resolves `next` at or above that floor. A missing lockfile, one that cannot be read,
 * one that records no `next` for such a package, an alias and a source other than a registry
 * release are findings too, because then the installed version is unknown. The floors default
 * to the embedded data; tests pass their own.
 *
 * @param {{ root: string, floors?: Record<string, string> }} options
 * @returns {CheckResult}
 */
export function checkNextFloor({ root, floors = GENERATED.securityFloors.next }) {
  const id = "check-next-floor";
  const findings = [];
  const add = (relativePath, line, message) =>
    findings.push({ id, path: relativePath, line, message });
  const { packages, truncated } = nextPackages(root);
  if (packages.length === 0) {
    return {
      findings,
      summary: `${id}: no package.json depends on next; nothing to check`,
      details: { floors, checked: GENERATED.securityFloors.checked, truncated },
    };
  }
  /** @type {Map<string, Array<{ packageJson: string, installs: boolean }>>} */
  const served = new Map();
  for (const pkg of packages) {
    for (const { spec, line } of pkg.declared) {
      const problem = nextRangeProblem(spec, floors);
      if (problem !== null) add(pkg.packageJson, line, problem);
    }
    const lockfiles = nearestLockfiles(root, pkg.dir);
    if (lockfiles.length === 0 && pkg.installs) {
      const where = pkg.dir === "." ? "the project root" : `${pkg.dir} or a parent directory`;
      add(
        pkg.packageJson,
        pkg.line,
        `depends on next, but no lockfile was found in ${where}; commit the lockfile, so the ` +
          "resolved version can be checked",
      );
    }
    for (const lockfile of lockfiles) {
      served.set(lockfile, [...(served.get(lockfile) ?? []), pkg]);
    }
  }
  const lockfiles = [];
  for (const [lockfile, users] of [...served].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    const read = readLockfile(root, lockfile);
    if ("error" in read) {
      add(lockfile, read.line, read.error);
      continue;
    }
    const entries = new Map();
    for (const locked of read.versions) {
      const key = `${locked.alias ?? ""}@${locked.version}@${locked.from ?? ""}`;
      if (!entries.has(key)) entries.set(key, locked);
    }
    const versions = [...entries.values()]
      .filter((locked) => locked.alias === undefined && locked.from === undefined)
      .map((locked) => locked.version);
    lockfiles.push({ path: lockfile, packages: users.map((user) => user.packageJson), versions });
    const installers = users.filter((user) => user.installs).map((user) => user.packageJson);
    if (entries.size === 0 && installers.length > 0) {
      add(
        lockfile,
        1,
        `records no next, though ${installers.join(" and ")} depends on it; run the install so ` +
          "the lockfile records the version it resolves",
      );
    }
    for (const locked of entries.values()) {
      const problem = lockedNextProblem(locked, floors);
      if (problem !== null) add(lockfile, locked.line, problem);
    }
  }
  const sorted = sortFindings(findings);
  const versions = [...new Set(lockfiles.flatMap((entry) => entry.versions))];
  let summary;
  if (sorted.length > 0) {
    summary = `${id}: ${plural(sorted.length, "problem")} with the Next.js security floor`;
  } else if (versions.length === 0) {
    summary = `${id}: no lockfile records next; only peer dependencies name it`;
  } else {
    summary = `${id}: next ${versions.join(", ")} meets the security floor (${plural(lockfiles.length, "lockfile")})`;
  }
  return {
    findings: sorted,
    summary,
    details: {
      floors,
      checked: GENERATED.securityFloors.checked,
      packages: packages.map((pkg) => ({
        path: pkg.packageJson,
        installs: pkg.installs,
        declared: pkg.declared.map((entry) => entry.spec),
      })),
      lockfiles,
      truncated,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Laravel configuration checks
// ---------------------------------------------------------------------------------------------
//
// The checks that keep the Laravel analysis and test floor from being lowered by configuration:
// the PHPStan floor and inline ignores (BE-004, BE-098), the PHPStan error budget (BE-005) and the
// test runner's failure flags (BE-107). Each runs in every Laravel app of the project: the
// manifest's laravel track roots, or the apps detection finds when the manifest names none.

/** PHPStan's configuration files, in the order PHPStan picks the first that exists. */
export const PHPSTAN_CONFIG_FILES = Object.freeze([
  "phpstan.neon",
  "phpstan.neon.dist",
  "phpstan.dist.neon",
]);

/** PHPUnit's configuration files, in the order PHPUnit picks the first that exists. */
export const PHPUNIT_CONFIG_FILES = Object.freeze([
  "phpunit.xml",
  "phpunit.xml.dist",
  "phpunit.dist.xml",
]);

/** Directories of a Laravel app that PHPStan analyses at every level (ADR 0038). */
export const PHPSTAN_REQUIRED_DIRS = Object.freeze(["app", "database", "routes", "tests"]);

/** Directories a scan of an app's PHP files never enters. */
const PHP_SCAN_PRUNED = new Set(["vendor", "node_modules", "storage", ".git"]);

/** Most PHP files a scan of one analysed path reads; a longer scan fails instead of passing. */
const MAX_PHP_SCAN_FILES = 200_000;

/** Largest PHP file a scan reads; a larger one fails the scan instead of being skipped. */
const MAX_PHP_SCAN_BYTES = 16 * 1024 * 1024;

/** Time limit of a PHPStan or git run, in milliseconds. */
const LARAVEL_TOOL_TIMEOUT_MS = 120_000;

/** Sub-checks of check-phpstan-config, each run on its own with `check-phpstan-config <name>`. */
export const PHPSTAN_CONFIG_SUB_CHECKS = Object.freeze({
  floor:
    "The effective PHPStan level meets rules.BE-004.minLevel, app, database, routes and tests are analysed, every exclusion has a dated allowlist entry, unmatched ignores are reported, and the composer analyse script does not narrow the run.",
  "ignore-comments":
    "The effective configuration rejects an inline ignore without a reason, and no analysed file uses @phpstan-ignore-line or @phpstan-ignore-next-line.",
});

/** Sub-checks of check-baselines, one per tool whose ignores form an error budget. */
export const BASELINE_SUB_CHECKS = Object.freeze({
  phpstan:
    "The PHPStan error budget (baseline counts, other ignoreErrors entries and inline ignores) has a count for every baseline entry and, with --base, did not grow.",
});

/** Sub-checks of check-security-suites. */
export const SECURITY_SUITES_SUB_CHECKS = Object.freeze({
  "runner-flags":
    "PHPUnit's configuration fails on incomplete and risky tests, the composer test script passes --fail-on-incomplete, and no composer script or workflow passes a --do-not-fail-on flag.",
});

function selectSubChecks(check, table, subCheck) {
  if (subCheck === null) return Object.keys(table);
  if (!Object.hasOwn(table, subCheck)) {
    throw new UsageError(
      `${check} has no sub-check "${subCheck}"; it has ${Object.keys(table).join(", ")}`,
    );
  }
  return [subCheck];
}

/** The manifest's value, or null when it is missing or not JSON (check-standard-config says why). */
function readManifestQuietly(root) {
  const text = readSmallText(path.join(root, ...MANIFEST_PATH.split("/")), 1024 * 1024);
  if (text === null) return null;
  const parsed = parseJsonWithLines(text);
  return parsed.ok && isPlainObject(parsed.value) ? parsed.value : null;
}

/**
 * A rule option from the manifest's `rules.<RULE-ID>.<option>`, or the schema's default when the
 * manifest does not set it or sets a value the schema rejects (check-standard-config reports it).
 */
function manifestRuleOption(root, ruleId, option) {
  const schema = GENERATED.standardSchema.properties.rules.properties[ruleId].properties[option];
  const manifest = readManifestQuietly(root);
  const rules = isPlainObject(manifest?.rules) ? manifest.rules : {};
  const options = isPlainObject(rules[ruleId]) ? rules[ruleId] : {};
  const value = options[option];
  if (value !== undefined && validateAgainstSchema(schema, value).length === 0) return value;
  return schema.default;
}

/**
 * The project's Laravel apps, as root-relative directories (`.` for the root): the manifest's
 * laravel track roots when it declares the track, otherwise the directories of the Laravel
 * composer.json files detection finds. A directory without a composer.json is left out.
 *
 * @param {string} root
 * @returns {string[]}
 */
export function laravelAppDirs(root) {
  const manifest = readManifestQuietly(root);
  const declared = Array.isArray(manifest?.tracks) && manifest.tracks.includes("laravel");
  const dirs = declared
    ? trackRootDirs(manifest, "laravel")
    : detectTracks(root).sources.laravel.map((source) => path.posix.dirname(source));
  return [...new Set(dirs)]
    .filter((dir) => isSafeProjectDir(dir))
    .filter((dir) => fs.existsSync(path.join(root, ...dir.split("/"), "composer.json")))
    .sort();
}

/** `dir/name` for a root-relative directory, without a leading `./`. */
function inDir(dir, name) {
  return dir === "." ? name : `${dir}/${name}`;
}

/** The first of `names` that exists as a file in `dir` (root-relative), or null. */
function firstFile(root, dir, names) {
  for (const name of names) {
    const rel = inDir(dir, name);
    try {
      if (fs.statSync(path.join(root, ...rel.split("/"))).isFile()) return rel;
    } catch {
      // Not there; try the next name.
    }
  }
  return null;
}

/** 1-based line of the first line of `text` that `pattern` matches, or 1. */
function lineMatching(text, pattern) {
  const index = text.split("\n").findIndex((line) => pattern.test(line));
  return index === -1 ? 1 : index + 1;
}

/**
 * Splits a command line into words the way a POSIX shell does for plain words and quoted strings;
 * expansions and operators are kept as text.
 *
 * @param {string} command
 * @returns {string[]}
 */
export function splitCommandWords(command) {
  const words = [];
  let word = "";
  let started = false;
  let quote = null;
  for (const char of command) {
    if (quote !== null) {
      if (char === quote) quote = null;
      else word += char;
    } else if (char === "'" || char === '"') {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) words.push(word);
      word = "";
      started = false;
    } else {
      word += char;
      started = true;
    }
  }
  if (started) words.push(word);
  return words;
}

/**
 * The commands a composer script runs, with the JSON pointer of each: script references
 * (`@name`) are followed once each; `@php` and `@composer` become `php` and `composer`.
 *
 * @param {Record<string, unknown>} scripts composer.json's `scripts`
 * @param {string} name
 * @returns {Array<{ command: string, pointer: string }>}
 */
export function composerScriptCommands(scripts, name, seen = new Set()) {
  if (!Object.hasOwn(scripts, name) || seen.has(name)) return [];
  seen.add(name);
  const value = scripts[name];
  const list = Array.isArray(value) ? value : [value];
  const commands = [];
  list.forEach((entry, index) => {
    if (typeof entry !== "string") return;
    const pointer = `/scripts/${pointerToken(name)}${Array.isArray(value) ? `/${index}` : ""}`;
    const reference = /^@([^\s]+)(?:\s|$)/.exec(entry.trim());
    if (reference && !["php", "composer", "putenv"].includes(reference[1])) {
      commands.push(...composerScriptCommands(scripts, reference[1], seen));
      return;
    }
    commands.push({ command: entry.trim().replace(/^@(php|composer)\b/, "$1"), pointer });
  });
  return commands;
}

/** PHPStan options that take their value as the next word. */
const PHPSTAN_VALUE_OPTIONS = new Set([
  "--memory-limit",
  "--error-format",
  "--autoload-file",
  "-a",
  "--tmp-file",
  "--instead-of",
]);

/**
 * What in a command narrows a PHPStan analysis: `--level`, `-l`, `-c` and `--configuration`, and
 * paths after `analyse`. An empty list for a command that does not run `phpstan analyse`.
 *
 * @param {string} command
 * @returns {string[]}
 */
export function phpstanNarrowing(command) {
  const words = splitCommandWords(command);
  const binary = words.findIndex((word) => /(?:^|[\\/])phpstan(?:\.phar)?$/.test(word));
  if (binary === -1) return [];
  const verb = words.findIndex(
    (word, index) => index > binary && (word === "analyse" || word === "analyze"),
  );
  if (verb === -1) return [];
  const problems = [];
  for (let index = verb + 1; index < words.length; index += 1) {
    const word = words[index];
    if (word === "--") {
      problems.push(...words.slice(index + 1).map((rest) => `the path ${rest}`));
      break;
    }
    if (word === "--level" || word.startsWith("--level=") || /^-l/.test(word)) {
      problems.push(`${word.split("=")[0].replace(/^-l.+$/, "-l")}`);
      if (word === "--level" || word === "-l") index += 1;
    } else if (word === "--configuration" || word.startsWith("--configuration=")) {
      problems.push("--configuration");
      if (word === "--configuration") index += 1;
    } else if (/^-c/.test(word)) {
      problems.push("-c");
      if (word === "-c") index += 1;
    } else if (PHPSTAN_VALUE_OPTIONS.has(word)) {
      index += 1;
    } else if (word.startsWith("-") || /^@(?:no_)?additional_args$/.test(word)) {
      continue;
    } else if (/^(?:&&|\|\||;|\||>|2>|<)$/.test(word)) {
      break;
    } else {
      problems.push(`the path ${word}`);
    }
  }
  return problems;
}

/**
 * Runs PHPStan's `dump-parameters` in an app and returns the effective, merged parameters, or
 * the reason it could not.
 *
 * @param {string} appAbs
 * @returns {{ parameters: Record<string, unknown>, config: string | null } | { error: string }}
 */
function phpstanParameters(appAbs) {
  if (!fs.existsSync(path.join(appAbs, "vendor", "bin", "phpstan"))) {
    return {
      error:
        "PHPStan is not installed (vendor/bin/phpstan is missing); run composer install so " +
        "the effective configuration can be read",
    };
  }
  const php = process.env.PHP_BINARY || "php";
  const result = spawnSync(
    php,
    ["vendor/bin/phpstan", "dump-parameters", "--json", "--no-interaction"],
    {
      cwd: appAbs,
      encoding: "utf8",
      timeout: LARAVEL_TOOL_TIMEOUT_MS,
      windowsHide: true,
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  if (result.error) {
    return {
      error: `could not run ${php} vendor/bin/phpstan dump-parameters (${result.error.code})`,
    };
  }
  const note = /Using configuration file (.+?)\.?\s*$/m.exec(result.stderr ?? "");
  if (result.status !== 0) {
    const reason = (result.stderr ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "" && !line.startsWith("Note: "));
    return {
      error: `PHPStan could not read its configuration: ${reason.slice(0, 3).join(" ") || `exit ${result.status}`}`,
    };
  }
  for (const text of [result.stdout, restoreConsoleEscapes(result.stdout)]) {
    try {
      const parameters = JSON.parse(text);
      if (!isPlainObject(parameters)) break;
      return { parameters, config: note ? note[1] : null };
    } catch {
      // Try the restored text, then give up.
    }
  }
  return { error: "PHPStan's dump-parameters did not print JSON" };
}

/**
 * PHPStan prints the dump through Symfony Console's formatter, which turns `\<` into `<` and
 * `\>` into `>`. Inside a JSON string that eats one backslash of an escaped backslash before an
 * angle bracket, as in the baseline pattern `Collection\<int\>`, and leaves an escape JSON does
 * not have. This puts that backslash back; text the formatter left valid comes out unchanged.
 *
 * @param {string} json
 * @returns {string}
 */
export function restoreConsoleEscapes(json) {
  let out = "";
  let inString = false;
  for (let index = 0; index < json.length; index += 1) {
    const char = json[index];
    if (!inString) {
      inString = char === '"';
      out += char;
    } else if (char === "\\") {
      const next = json[index + 1] ?? "";
      // A valid escape is copied as a pair, so the second backslash of an escaped backslash
      // never starts an escape of its own.
      out += next === "<" || next === ">" ? "\\\\" : char + next;
      if (next !== "<" && next !== ">") index += 1;
    } else {
      inString = char !== '"';
      out += char;
    }
  }
  return out;
}

/** The rule's allowlist entries that are in force today, each with its line. */
function activeAllowlistEntries(root, ruleId, today) {
  const rel = `${allowlistsDirOf(root)}/${ruleId}.json`;
  const read = readProjectJson(root, rel, "allowlist");
  const value = read.document?.value;
  if (!isPlainObject(value) || !Array.isArray(value.entries)) return { path: rel, entries: [] };
  const entries = [];
  value.entries.forEach((entry, index) => {
    if (!isPlainObject(entry) || typeof entry.match !== "string") return;
    if (typeof entry.expires !== "string" || !isCalendarDate(entry.expires)) return;
    if (entry.expires < today) return;
    entries.push({ match: entry.match, line: lineOf(read.document.lines, `/entries/${index}`) });
  });
  return { path: rel, entries };
}

/** A path PHPStan reports (absolute, maybe a glob) relative to the project root, with `/`. */
function projectPath(root, absolute) {
  const rel = path.relative(root, absolute).split(path.sep).join("/");
  return rel === "" ? "." : rel;
}

function phpstanLevelValue(level) {
  if (level === "max") return Number.POSITIVE_INFINITY;
  if (typeof level === "number") return level;
  if (typeof level === "string" && /^\d+$/.test(level)) return Number(level);
  return null;
}

/** Every exclusion of PHPStan's excludePaths, in its list or its analyse/analyseAndScan form. */
function excludedPaths(exclude) {
  const excluded = [];
  if (Array.isArray(exclude)) excluded.push(...exclude);
  else if (isPlainObject(exclude)) {
    for (const list of Object.values(exclude)) if (Array.isArray(list)) excluded.push(...list);
  }
  return [...new Set(excluded.filter((item) => typeof item === "string"))];
}

/** The directories Symfony Finder's ignoreVCS() leaves out besides the dot directories. */
const PHPSTAN_VCS_DIRECTORIES = new Set(["_svn", "CVS", "_darcs"]);

/**
 * PHP's fnmatch() as PHPStan calls it on an exclusion: no flags on POSIX, so `*` and `?` also
 * match `/` and a backslash escapes; FNM_NOESCAPE and FNM_CASEFOLD on Windows.
 */
function fnmatchRegExp(pattern, windows) {
  const literal = (char) => char.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  let source = "";
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === "*") source += "[\\s\\S]*";
    else if (char === "?") source += "[\\s\\S]";
    else if (char === "\\" && !windows && index + 1 < pattern.length) {
      index += 1;
      source += literal(pattern[index]);
    } else if (char === "[") {
      let start = index + 1;
      if (pattern[start] === "!" || pattern[start] === "^") start += 1;
      if (pattern[start] === "]") start += 1;
      const close = pattern.indexOf("]", start);
      if (close === -1) {
        source += "\\[";
        continue;
      }
      let body = pattern.slice(index + 1, close);
      const negate = body.startsWith("!") || body.startsWith("^");
      if (negate) body = body.slice(1);
      source += `[${negate ? "^" : ""}${body.replace(/[\\\]^]/g, "\\$&")}]`;
      index = close;
    } else source += literal(char);
  }
  return new RegExp(`^${source}$`, windows ? "i" : "");
}

/**
 * PHPStan's FileExcluder: an exclusion with `*`, `?`, `[` or `]` is an fnmatch() pattern, an
 * existing file excludes itself, an existing directory every file under it, and anything else
 * nothing. Returns the test for a file and the directories a walk can skip.
 */
function phpstanExcluder(excludes) {
  const windows = process.platform === "win32";
  const normalize = (entry) => (windows ? entry.replaceAll("\\", "/") : entry);
  const files = new Set();
  const dirs = [];
  const patterns = [];
  for (const entry of excludes) {
    const trailing = /[\\/]$/.test(entry);
    let resolved = normalize(path.resolve(entry));
    if (trailing && !resolved.endsWith("/")) resolved += "/";
    if (/[*?[\]]/.test(resolved)) {
      patterns.push(fnmatchRegExp(resolved, windows));
      continue;
    }
    let stat = null;
    try {
      stat = fs.statSync(resolved);
    } catch {
      continue;
    }
    if (stat.isFile()) files.add(resolved);
    else if (stat.isDirectory()) dirs.push(resolved.endsWith("/") ? resolved : `${resolved}/`);
  }
  return {
    file(fileAbs) {
      const file = normalize(fileAbs);
      return (
        files.has(file) ||
        dirs.some((dir) => file.startsWith(dir)) ||
        patterns.some((pattern) => pattern.test(file))
      );
    },
    dir(dirAbs) {
      const dir = `${normalize(dirAbs)}/`;
      return dirs.some((prefix) => dir.startsWith(prefix));
    },
  };
}

/**
 * The files PHPStan analyses, found the way its FileFinder finds them: a path that is a file
 * counts whatever its extension; a directory is walked for the configured file extensions,
 * following symbolic links (a link back into its own walk ends there) and leaving out dot files and
 * VCS directories; then the analyse exclusions apply. A directory it cannot list is returned, so
 * the caller can fail on it.
 */
function phpstanAnalysedFiles(paths, excludes, extensions) {
  const excluder = phpstanExcluder(excludes);
  const suffixes = extensions.map((extension) => `.${extension}`);
  const files = new Set();
  const unreadable = [];
  let truncated = false;
  const add = (file) => {
    if (excluder.file(file) || files.has(file)) return;
    if (files.size >= MAX_PHP_SCAN_FILES) truncated = true;
    else files.add(file);
  };
  for (const entry of paths) {
    const start = path.resolve(entry);
    let stat;
    try {
      stat = fs.statSync(start);
    } catch {
      continue;
    }
    if (stat.isFile()) {
      add(start);
      continue;
    }
    const stack = [{ dir: start, ancestors: new Set() }];
    while (stack.length > 0 && !truncated) {
      const { dir, ancestors } = stack.pop();
      let real;
      let listing;
      try {
        real = fs.realpathSync(dir);
        if (ancestors.has(real)) continue;
        listing = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        unreadable.push(dir);
        continue;
      }
      const within = new Set(ancestors).add(real);
      for (const item of listing) {
        if (item.name.startsWith(".") || PHPSTAN_VCS_DIRECTORIES.has(item.name)) continue;
        const full = path.join(dir, item.name);
        let kind = item;
        if (item.isSymbolicLink()) {
          try {
            kind = fs.statSync(full);
          } catch {
            continue;
          }
        }
        if (kind.isDirectory()) {
          if (!excluder.dir(full)) stack.push({ dir: full, ancestors: within });
        } else if (suffixes.some((suffix) => item.name.endsWith(suffix))) {
          add(full);
        }
      }
    }
  }
  return { files: [...files].sort(), truncated, unreadable: unreadable.sort() };
}

/** Root-relative PHP files under `dirAbs`, skipping vendor and generated directories. */
function phpFilesUnder(root, dirAbs) {
  const files = [];
  let truncated = false;
  const stack = [dirAbs];
  while (stack.length > 0) {
    const dir = stack.pop();
    let listing;
    try {
      listing = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of listing) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const rel = projectPath(root, full);
        if (!PHP_SCAN_PRUNED.has(entry.name) && !rel.endsWith("bootstrap/cache")) stack.push(full);
      } else if (entry.isFile() && entry.name.endsWith(".php")) {
        if (files.length >= MAX_PHP_SCAN_FILES) {
          truncated = true;
          break;
        }
        files.push(full);
      }
    }
  }
  return { files: files.sort(), truncated };
}

/**
 * check-phpstan-config (BE-004, BE-098): reads each Laravel app's effective PHPStan parameters
 * with `phpstan dump-parameters`, so a local phpstan.neon that overrides phpstan.neon.dist is
 * read too. `floor` fails when the level is below `rules.BE-004.minLevel` (8 by default), when
 * app, database, routes or tests is not analysed, when an exclusion has no allowlist entry in
 * force (an entry that excuses no exclusion fails too), when reportUnmatchedIgnoredErrors is off,
 * and when the composer analyse script passes --level, -l, -c, --configuration or paths.
 * `ignore-comments` fails when reportIgnoresWithoutComments is off and on each
 * `@phpstan-ignore-line` or `@phpstan-ignore-next-line` in an analysed PHP file; a scan it cannot
 * finish fails too. Tests pass their own `dump` in place of PHPStan.
 *
 * @param {{ root: string, subCheck?: string | null, today?: string,
 *   dump?: (appAbs: string) => ReturnType<typeof phpstanParameters> }} options
 * @returns {CheckResult}
 */
export function checkPhpstanConfig({
  root,
  subCheck = null,
  today = todayUtc(),
  dump = phpstanParameters,
}) {
  const check = "check-phpstan-config";
  const subChecks = selectSubChecks(check, PHPSTAN_CONFIG_SUB_CHECKS, subCheck);
  const findings = [];
  const apps = laravelAppDirs(root);
  const minLevel = manifestRuleOption(root, "BE-004", "minLevel");
  const details = { minLevel, apps: [] };
  const allowlist = activeAllowlistEntries(root, "BE-004", today);
  const used = new Set();
  for (const app of apps) {
    const appAbs = path.join(root, ...app.split("/"));
    const composerJson = inDir(app, "composer.json");
    const read = dump(appAbs);
    if ("error" in read) {
      for (const sub of subChecks) {
        findings.push({ id: `${check}:${sub}`, path: composerJson, line: 1, message: read.error });
      }
      continue;
    }
    const { parameters } = read;
    const config = read.config
      ? projectPath(root, read.config)
      : firstFile(root, app, PHPSTAN_CONFIG_FILES);
    const configText = config
      ? (readSmallText(path.join(root, ...config.split("/")), MAX_TEXT_BYTES) ?? "")
      : "";
    const where = config ?? composerJson;
    const lineOfKey = (key) => lineMatching(configText, new RegExp(`^\\s*${key}\\s*:`));
    const paths = Array.isArray(parameters.paths)
      ? parameters.paths.filter((entry) => typeof entry === "string")
      : [];
    details.apps.push({ app, config, level: parameters.level ?? null, paths: paths.length });

    if (subChecks.includes("floor")) {
      const id = `${check}:floor`;
      const level = phpstanLevelValue(parameters.level);
      if (level === null) {
        findings.push({
          id,
          path: where,
          line: lineOfKey("level"),
          message: `sets no PHPStan level; set level ${minLevel} or higher (rules.BE-004.minLevel)`,
        });
      } else if (level < minLevel) {
        findings.push({
          id,
          path: where,
          line: lineOfKey("level"),
          message:
            `level ${parameters.level} is below the floor ${minLevel} (rules.BE-004.minLevel); ` +
            "the level only rises: fix the errors, or move them into the baseline",
        });
      }
      for (const dir of PHPSTAN_REQUIRED_DIRS) {
        const dirAbs = path.join(appAbs, dir);
        if (!fs.existsSync(dirAbs)) continue;
        const covered = paths.some((entry) => {
          const relative = path.relative(path.resolve(entry), dirAbs);
          return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
        });
        if (!covered) {
          findings.push({
            id,
            path: where,
            line: lineOfKey("paths"),
            message: `does not analyse ${inDir(app, dir)}; list ${dir} under paths`,
          });
        }
      }
      for (const entry of excludedPaths(parameters.excludePaths)) {
        const match = projectPath(root, path.resolve(entry));
        const excuse = allowlist.entries.find((candidate) => candidate.match === match);
        if (excuse) {
          used.add(excuse.match);
          continue;
        }
        findings.push({
          id,
          path: where,
          line: lineOfKey("excludePaths"),
          message:
            `excludes ${match} from the analysis without an allowlist entry in force; add a ` +
            `dated entry whose match is "${match}" to ${allowlist.path}, or analyse it`,
        });
      }
      if (parameters.reportUnmatchedIgnoredErrors !== true) {
        findings.push({
          id,
          path: where,
          line: lineOfKey("reportUnmatchedIgnoredErrors"),
          message:
            "turns reportUnmatchedIgnoredErrors off, so a baseline entry that no longer matches " +
            "stays; set it to true",
        });
      }
      const composer = readProjectJson(root, composerJson, id);
      findings.push(...composer.findings);
      const scripts = isPlainObject(composer.document?.value?.scripts)
        ? composer.document.value.scripts
        : {};
      for (const { command, pointer } of composerScriptCommands(scripts, "analyse")) {
        const narrowing = phpstanNarrowing(command);
        if (narrowing.length === 0) continue;
        findings.push({
          id,
          path: composerJson,
          line: lineOf(composer.document.lines, pointer),
          message:
            `the analyse script passes ${narrowing.join(", ")} to PHPStan, which overrides the ` +
            `configuration the floor reads; set them in ${config ?? "phpstan.neon.dist"} instead`,
        });
      }
    }

    if (subChecks.includes("ignore-comments")) {
      const id = `${check}:ignore-comments`;
      if (parameters.reportIgnoresWithoutComments !== true) {
        findings.push({
          id,
          path: where,
          line: lineOfKey("reportIgnoresWithoutComments"),
          message:
            "turns reportIgnoresWithoutComments off, so an inline ignore needs no reason; set it " +
            "to true",
        });
      }
      const extensions = Array.isArray(parameters.fileExtensions)
        ? parameters.fileExtensions.filter((item) => typeof item === "string" && item !== "")
        : [];
      const scan = phpstanAnalysedFiles(
        paths,
        excludedPaths(parameters.excludePaths),
        extensions.length > 0 ? extensions : ["php"],
      );
      if (scan.truncated) {
        findings.push({
          id,
          path: where,
          line: lineOfKey("paths"),
          message: `analyses more than ${MAX_PHP_SCAN_FILES} files, so the scan for ignore comments stopped`,
        });
      }
      for (const dir of scan.unreadable) {
        findings.push({
          id,
          path: projectPath(root, dir),
          line: 1,
          message: "cannot be listed, so it was not scanned for ignore comments",
        });
      }
      for (const file of scan.files) {
        const text = readSmallText(file, MAX_PHP_SCAN_BYTES);
        if (text === null) {
          findings.push({
            id,
            path: projectPath(root, file),
            line: 1,
            message: "cannot be read, so it was not scanned for ignore comments",
          });
          continue;
        }
        text.split("\n").forEach((line, index) => {
          const legacy = /@phpstan-ignore-(?:next-)?line\b/.exec(line);
          if (!legacy) return;
          findings.push({
            id,
            path: projectPath(root, file),
            line: index + 1,
            message:
              `${legacy[0]} ignores every error on the line without naming one; write ` +
              "@phpstan-ignore <identifier> (<reason>) instead",
          });
        });
      }
    }
  }
  if (subChecks.includes("floor")) {
    for (const entry of allowlist.entries) {
      if (used.has(entry.match)) continue;
      findings.push({
        id: `${check}:floor`,
        path: allowlist.path,
        line: entry.line,
        message: `the entry for "${entry.match}" excuses no exclusion; remove it`,
      });
    }
  }
  const sorted = sortFindings(findings);
  const scope = subCheck === null ? check : `${check}:${subCheck}`;
  let summary;
  if (apps.length === 0) summary = `${scope}: no Laravel app; nothing to check`;
  else if (sorted.length > 0) summary = `${scope}: ${plural(sorted.length, "problem")}`;
  else summary = `${scope}: the PHPStan floor holds in ${plural(apps.length, "Laravel app")}`;
  return { findings: sorted, summary, details };
}

// ----- check-baselines -----------------------------------------------------------------------

/** Width of a line's leading whitespace, a tab counting four. */
function indentWidth(line) {
  let width = 0;
  for (const char of line) {
    if (char === " ") width += 1;
    else if (char === "\t") width += 4;
    else break;
  }
  return width;
}

/**
 * The items of a NEON list under `key:` (block form `- item`, or an inline `[a, b]`), each with
 * its text and 1-based line. Enough of NEON for `includes` and `ignoreErrors`.
 *
 * @param {string} text
 * @param {string} key
 * @returns {Array<{ text: string, line: number }>}
 */
export function neonListItems(text, key) {
  const lines = text.split(/\r?\n/);
  const items = [];
  const keyPattern = new RegExp(`^[ \\t]*${key}:[ \\t]*(.*?)[ \\t]*(?:#.*)?$`);
  for (let index = 0; index < lines.length; index += 1) {
    const match = keyPattern.exec(lines[index]);
    if (!match) continue;
    const inline = /^\[(.*)\]$/.exec(match[1]);
    if (inline) {
      for (const part of inline[1].split(",")) {
        if (part.trim() !== "") items.push({ text: part.trim(), line: index + 1 });
      }
      continue;
    }
    if (match[1] !== "") continue;
    const indent = indentWidth(lines[index]);
    let itemIndent = null;
    let current = null;
    for (let next = index + 1; next < lines.length; next += 1) {
      const line = lines[next];
      if (/^\s*(?:#.*)?$/.test(line)) continue;
      const width = indentWidth(line);
      if (width <= indent) break;
      const trimmed = line.trim();
      if (/^-(?:\s|$)/.test(trimmed) && (itemIndent === null || width === itemIndent)) {
        itemIndent = width;
        current = { text: trimmed.slice(1).trim(), line: next + 1 };
        items.push(current);
      } else if (current !== null) {
        current.text += `\n${trimmed}`;
      }
    }
  }
  return items;
}

/** The errors an ignoreErrors item ignores: its `count`, or null when it has none. */
function ignoreItemCount(text) {
  const match = /(?:^|[\n{,]\s*)count\s*:\s*(\d+)/.exec(text);
  return match ? Number(match[1]) : null;
}

/** A NEON include path without quotes and comments. */
function neonIncludePath(text) {
  return text
    .replace(/\s+#.*$/, "")
    .trim()
    .replace(/^(['"])(.*)\1$/, "$2");
}

function gitRun(root, args) {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    timeout: LARAVEL_TOOL_TIMEOUT_MS,
    windowsHide: true,
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return {
    ok: !result.error && result.status === 0,
    status: result.error ? null : result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

/**
 * Where the budget is read: the working tree, or a commit (`rev`). In a git work tree the inline
 * ignores are counted with `git grep`, so files .gitignore keeps out are not counted.
 */
function budgetSource(root, rev, useGit) {
  return {
    rev,
    read(rel) {
      if (rev === null) return readSmallText(path.join(root, ...rel.split("/")), MAX_TEXT_BYTES);
      const shown = gitRun(root, ["show", `${rev}:./${rel}`]);
      return shown.ok ? shown.stdout : null;
    },
    /** Lines with an inline ignore, per root-relative PHP file under `app`. */
    inlineIgnores(app) {
      const counts = new Map();
      const keep = (rel) =>
        rel.endsWith(".php") &&
        !rel.split("/").some((part) => PHP_SCAN_PRUNED.has(part)) &&
        !rel.includes("bootstrap/cache/");
      if (rev === null && !useGit) {
        const appAbs = path.join(root, ...app.split("/"));
        for (const file of phpFilesUnder(root, appAbs).files) {
          const text = readSmallText(file, MAX_TEXT_BYTES) ?? "";
          const lines = text.split("\n").filter((line) => line.includes("@phpstan-ignore")).length;
          if (lines > 0) counts.set(projectPath(root, file), lines);
        }
        return counts;
      }
      const args = ["grep", "-c", "-I", "--no-color", "-F", "-e", "@phpstan-ignore"];
      if (rev === null) args.push("--untracked");
      else args.push(rev);
      args.push("--", app === "." ? "." : app);
      const run = gitRun(root, args);
      if (run.status !== 0 && run.status !== 1) {
        throw new UsageError(`git grep failed: ${run.stderr.trim().split("\n")[0]}`);
      }
      for (const line of run.stdout.split("\n")) {
        const text = rev === null ? line : line.slice(rev.length + 1);
        const split = text.lastIndexOf(":");
        if (split === -1) continue;
        const rel = text.slice(0, split);
        if (keep(rel)) counts.set(rel, Number(text.slice(split + 1)));
      }
      return counts;
    },
  };
}

/**
 * An app's PHPStan error budget at a source: the configuration PHPStan picks and the files it
 * includes from inside the app (not vendor), each `ignoreErrors` item counting its `count` (or one
 * without), and every line of an app PHP file with `@phpstan-ignore`.
 */
function phpstanBudget(root, app, source) {
  const config = PHPSTAN_CONFIG_FILES.map((name) => inDir(app, name)).find(
    (rel) => source.read(rel) !== null,
  );
  if (config === undefined) return null;
  const budget = { config, baseline: 0, ignoreErrors: 0, inline: 0, uncounted: [], files: [] };
  const queue = [config];
  const seen = new Set();
  const appAbs = path.join(root, ...app.split("/"));
  while (queue.length > 0) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    const text = source.read(rel);
    if (text === null) continue;
    budget.files.push(rel);
    const isBaseline = /baseline/i.test(path.posix.basename(rel));
    if (rel.endsWith(".php")) {
      const entries = text.split(/\$ignoreErrors\[\]\s*=/).slice(1);
      for (const entry of entries) {
        const count = /'count'\s*=>\s*(\d+)/.exec(entry);
        budget[isBaseline ? "baseline" : "ignoreErrors"] += count ? Number(count[1]) : 1;
      }
      continue;
    }
    for (const item of neonListItems(text, "ignoreErrors")) {
      const count = ignoreItemCount(item.text);
      budget[isBaseline ? "baseline" : "ignoreErrors"] += count ?? 1;
      if (count === null && isBaseline) budget.uncounted.push({ path: rel, line: item.line });
    }
    for (const item of neonListItems(text, "includes")) {
      const include = neonIncludePath(item.text);
      // A %parameter% path resolves to no file here, so what it includes is not counted.
      if (include === "") continue;
      const target = path.resolve(path.dirname(path.join(root, ...rel.split("/"))), include);
      const fromApp = path.relative(appAbs, target);
      if (fromApp.startsWith("..") || path.isAbsolute(fromApp)) continue;
      if (fromApp.split(path.sep).includes("vendor")) continue;
      queue.push(projectPath(root, target));
    }
  }
  for (const lines of source.inlineIgnores(app).values()) budget.inline += lines;
  budget.total = budget.baseline + budget.ignoreErrors + budget.inline;
  return budget;
}

function describeBudget(budget) {
  return (
    `${budget.total} (baseline ${budget.baseline}, other ignoreErrors ${budget.ignoreErrors}, ` +
    `inline ignores ${budget.inline})`
  );
}

/**
 * check-baselines (BE-005): the `phpstan` sub-check counts each Laravel app's PHPStan error
 * budget, the sum of the baseline's `count` entries, the other `ignoreErrors` entries and the
 * lines with an inline `@phpstan-ignore`, and fails on a baseline entry without a count. It also
 * fails when the budget grew since `base` (a commit, such as the pull request's base branch), or
 * without one since the last commit, so `composer check` and the Stop gate catch a baseline grown
 * in the working tree; outside git it compares nothing. An app with no PHPStan configuration at the
 * base starts its budget here, and so does a project whose base has no manifest: adopting the
 * Standard raises the level and adds its rules, so the change that adopts it sets the budget.
 * `head` reads a commit instead of the working tree.
 *
 * @param {{ root: string, subCheck?: string | null, base?: string | null, head?: string | null }} options
 * @returns {CheckResult}
 */
export function checkBaselines({ root, subCheck = null, base = null, head = null }) {
  const check = "check-baselines";
  selectSubChecks(check, BASELINE_SUB_CHECKS, subCheck);
  const id = `${check}:phpstan`;
  if (head !== null && base === null) throw new UsageError(`${check}: --head needs --base`);
  for (const rev of [base, head]) {
    if (rev === null) continue;
    if (!gitRun(root, ["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]).ok) {
      throw new UsageError(`${check}: ${rev} is not a commit of the git repository at --root`);
    }
  }
  const since =
    base ??
    (gitRun(root, ["rev-parse", "--verify", "--quiet", "HEAD^{commit}"]).ok ? "HEAD" : null);
  const comparing = since !== null;
  const headSource = budgetSource(root, head, comparing);
  const baseSource = comparing ? budgetSource(root, since, true) : null;
  // A base without the manifest is the project before it adopted the Standard.
  const adoptedAtBase = baseSource !== null && baseSource.read(MANIFEST_PATH) !== null;
  const findings = [];
  const apps = laravelAppDirs(root);
  const details = { base: since, head, apps: [] };
  for (const app of apps) {
    const current = phpstanBudget(root, app, headSource);
    if (current === null) continue;
    for (const entry of current.uncounted) {
      findings.push({
        id,
        path: entry.path,
        line: entry.line,
        message:
          "this baseline entry has no count, so it ignores the error any number of times; " +
          "regenerate the baseline with composer baseline:update",
      });
    }
    const previous = adoptedAtBase ? phpstanBudget(root, app, baseSource) : null;
    details.apps.push({
      app,
      head: describeBudget(current),
      base: previous === null ? null : describeBudget(previous),
    });
    if (previous !== null && current.total > previous.total) {
      findings.push({
        id,
        path: current.config,
        line: 1,
        message:
          `the PHPStan error budget grew from ${describeBudget(previous)} at ${since} to ` +
          `${describeBudget(current)}; fix the new errors instead of ignoring them (the ` +
          "baseline only shrinks)",
      });
    }
  }
  const sorted = sortFindings(findings);
  const scope = subCheck === null ? check : id;
  let summary;
  if (details.apps.length === 0) {
    summary = `${scope}: no Laravel app with a PHPStan configuration; nothing to check`;
  } else if (sorted.length > 0) {
    summary = `${scope}: ${plural(sorted.length, "problem")}`;
  } else {
    const budgets = details.apps
      .map((entry) => (entry.app === "." ? entry.head : `${entry.app} ${entry.head}`))
      .join("; ");
    let verdict = "every baseline entry is counted";
    if (comparing && !adoptedAtBase) {
      verdict = `the budget starts here, since ${since} has no manifest`;
    } else if (comparing) {
      verdict = base !== null ? "no growth since the base" : "no growth since the last commit";
    }
    summary = `${scope}: ${verdict}: ${budgets}`;
  }
  return { findings: sorted, summary, details };
}

// ----- check-security-suites -----------------------------------------------------------------

const PHPUNIT_DISABLE_FLAG = /--do-not-fail-on-(?:incomplete|risky)\b/;

/** The attributes of a PHPUnit configuration's root element, and its line. */
export function phpunitRootAttributes(text) {
  const masked = text.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, " "));
  const element = /<phpunit\b([^>]*)>/.exec(masked);
  if (!element) return null;
  const attributes = {};
  for (const match of element[1].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
    attributes[match[1]] = match[2] ?? match[3];
  }
  return { attributes, line: lineAt(masked, element.index) };
}

/** The configuration file a PHPUnit or Pest command names with -c or --configuration, if any. */
function namedPhpunitConfig(command) {
  const words = splitCommandWords(command);
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (word === "-c" || word === "--configuration") return words[index + 1] ?? null;
    if (word.startsWith("--configuration=")) return word.slice("--configuration=".length);
    if (/^-c./.test(word)) return word.slice(2);
  }
  return null;
}

/**
 * check-security-suites (BE-107): the `runner-flags` sub-check fails unless each Laravel app's
 * PHPUnit configuration (the one the composer test script names, else phpunit.xml,
 * phpunit.xml.dist or phpunit.dist.xml) sets failOnIncomplete and failOnRisky on its root
 * element and the test script passes --fail-on-incomplete, and it fails on --do-not-fail-on-
 * incomplete or --do-not-fail-on-risky in any composer script or GitHub Actions workflow.
 *
 * @param {{ root: string, subCheck?: string | null }} options
 * @returns {CheckResult}
 */
export function checkSecuritySuites({ root, subCheck = null }) {
  const check = "check-security-suites";
  selectSubChecks(check, SECURITY_SUITES_SUB_CHECKS, subCheck);
  const id = `${check}:runner-flags`;
  const findings = [];
  const apps = laravelAppDirs(root);
  for (const app of apps) {
    const composerJson = inDir(app, "composer.json");
    const composer = readProjectJson(root, composerJson, id);
    findings.push(...composer.findings);
    const scripts = isPlainObject(composer.document?.value?.scripts)
      ? composer.document.value.scripts
      : {};
    const testCommands = composerScriptCommands(scripts, "test");
    if (!testCommands.some(({ command }) => /(?:^|\s)--fail-on-incomplete\b/.test(command))) {
      findings.push({
        id,
        path: composerJson,
        line: composer.document ? lineOf(composer.document.lines, "/scripts/test") : 1,
        message:
          testCommands.length === 0
            ? "has no test script; add one that runs the suite with --fail-on-incomplete"
            : "the test script does not pass --fail-on-incomplete to the test runner",
      });
    }
    for (const [name, value] of Object.entries(scripts)) {
      const list = Array.isArray(value) ? value : [value];
      list.forEach((entry, index) => {
        if (typeof entry !== "string") return;
        const flag = PHPUNIT_DISABLE_FLAG.exec(entry);
        if (!flag) return;
        const pointer = `/scripts/${pointerToken(name)}${Array.isArray(value) ? `/${index}` : ""}`;
        findings.push({
          id,
          path: composerJson,
          line: lineOf(composer.document.lines, pointer),
          message: `the ${name} script passes ${flag[0]}, so such a test passes the run`,
        });
      });
    }
    const named = testCommands.map(({ command }) => namedPhpunitConfig(command)).find(Boolean);
    const config = named ? inDir(app, named) : firstFile(root, app, PHPUNIT_CONFIG_FILES);
    if (config === null) {
      findings.push({
        id,
        path: composerJson,
        line: 1,
        message: "the app has no phpunit.xml, phpunit.xml.dist or phpunit.dist.xml",
      });
      continue;
    }
    const text = readSmallText(path.join(root, ...config.split("/")), MAX_TEXT_BYTES);
    const phpunit = text === null ? null : phpunitRootAttributes(text);
    if (phpunit === null) {
      findings.push({
        id,
        path: config,
        line: 1,
        message: text === null ? "cannot be read" : "has no <phpunit> root element",
      });
      continue;
    }
    for (const attribute of ["failOnIncomplete", "failOnRisky"]) {
      const value = phpunit.attributes[attribute];
      if (typeof value === "string" && value.trim().toLowerCase() === "true") continue;
      findings.push({
        id,
        path: config,
        line: phpunit.line,
        message:
          `the <phpunit> element ${value === undefined ? "does not set" : `sets ${attribute}="${value}" instead of`} ` +
          `${attribute}="true", so such a test passes the run`,
      });
    }
  }
  const workflowsDir = path.join(root, ".github", "workflows");
  let workflows = [];
  try {
    workflows = fs
      .readdirSync(workflowsDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    // No workflows.
  }
  for (const name of workflows) {
    const rel = `.github/workflows/${name}`;
    const text = readSmallText(path.join(workflowsDir, name), MAX_TEXT_BYTES) ?? "";
    text.split("\n").forEach((line, index) => {
      const flag = PHPUNIT_DISABLE_FLAG.exec(line);
      if (!flag || /^\s*#/.test(line)) return;
      findings.push({
        id,
        path: rel,
        line: index + 1,
        message: `passes ${flag[0]}, so such a test passes the run`,
      });
    });
  }
  const sorted = sortFindings(findings);
  const scope = subCheck === null ? check : id;
  let summary;
  if (apps.length === 0) summary = `${scope}: no Laravel app; nothing to check`;
  else if (sorted.length > 0) summary = `${scope}: ${plural(sorted.length, "problem")}`;
  else
    summary = `${scope}: incomplete and risky tests fail the run in ${plural(apps.length, "Laravel app")}`;
  return { findings: sorted, summary, details: { apps, workflows: workflows.length } };
}

// ----- check-workflows -----------------------------------------------------------------------

/** Sub-checks of check-workflows. */
export const WORKFLOWS_SUB_CHECKS = Object.freeze({
  "quality-audit":
    "The Laravel quality job runs composer audit --locked as a blocking step of its own, in a workflow that every pull request reaches.",
});

/**
 * The quality job of each track whose kit ships a reusable workflow: the job id that workflow
 * defines. Web and mobile join when their kits ship theirs.
 */
const QUALITY_JOBS = Object.freeze({ laravel: "laravel-quality" });

/** Flags the audit step may pass besides --locked: the production scope and output only. */
const COMPOSER_AUDIT_FLAGS = new Set([
  "--locked",
  "--no-dev",
  "--no-interaction",
  "-n",
  "--ansi",
  "--no-ansi",
  "--no-plugins",
  "-v",
  "-vv",
  "-vvv",
  "--verbose",
  "--format=table",
  "--format=plain",
  "--format=json",
  "--format=summary",
  "--abandoned=ignore",
  "--abandoned=report",
  "--abandoned=fail",
]);

/** The shells GitHub Actions provides, by keyword; anything else is a custom command template. */
const BUILTIN_SHELL = /^(?:bash|sh|pwsh|powershell|cmd)$/;

/** A workflow line the reader does not follow; checks report it instead of guessing. */
export class WorkflowSyntaxError extends Error {
  /**
   * @param {string} message
   * @param {number} line  1-based line.
   */
  constructor(message, line) {
    super(message);
    this.name = "WorkflowSyntaxError";
    this.line = line;
  }
}

/** Line of each key or item of every mapping and sequence readWorkflowYaml returned. */
const YAML_LINES = new WeakMap();

/**
 * The 1-based line of a key (or a sequence index) in a mapping or sequence that readWorkflowYaml
 * returned, or `fallback` when it has none.
 */
export function yamlLine(container, key, fallback = 1) {
  return YAML_LINES.get(container)?.get(key) ?? fallback;
}

const YAML_ITEM = /^-(?:\s|$)/;

/** A `key: rest` line, with a plain or quoted key, or null. */
function yamlKey(content) {
  const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')\s*:(?:\s+(.*))?$/.exec(content);
  if (quoted) {
    let key = quoted[2]?.replace(/''/g, "'");
    if (quoted[1] !== undefined) {
      try {
        key = JSON.parse(`"${quoted[1]}"`);
      } catch {
        return null;
      }
    }
    return { key, rest: quoted[3] ?? "" };
  }
  const plain = /^([^\s#'"[\]{},&*!|>%@`?-][^#]*?|-[^\s#][^#]*?)\s*:(?:\s+(.*))?$/.exec(content);
  return plain ? { key: plain[1], rest: plain[2] ?? "" } : null;
}

/**
 * Reads the block-style YAML that GitHub Actions workflows are written in: mappings, sequences
 * (indented or not under their key), plain and quoted scalars, `|` and `>` block scalars and
 * one-line flow collections. Anchors, aliases, tags, merge keys, explicit keys, multi-line quoted
 * values and second documents raise WorkflowSyntaxError: a check must not pass what it could not
 * read. Every scalar stays a string, and an empty value is null; {@link yamlLine} gives each
 * key's line.
 *
 * @param {string} text
 * @returns {unknown}
 * @throws {WorkflowSyntaxError}
 */
export function readWorkflowYaml(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  let index = 0;
  const fail = (message, at = index) => {
    throw new WorkflowSyntaxError(message, at + 1);
  };
  const indentOf = (line) => line.length - line.replace(/^ +/, "").length;
  const skip = () => {
    while (index < lines.length && /^\s*(?:#.*)?$/.test(lines[index])) index += 1;
    if (index < lines.length && /^ *\t/.test(lines[index])) fail("indents with a tab");
  };

  const quotedAt = (text, start, at) => {
    let end = start + 1;
    if (text[start] === "'") {
      let value = "";
      while (end < text.length) {
        if (text[end] === "'" && text[end + 1] === "'") {
          value += "'";
          end += 2;
        } else if (text[end] === "'") {
          return { value, end: end + 1 };
        } else {
          value += text[end];
          end += 1;
        }
      }
    } else {
      while (end < text.length) {
        if (text[end] === "\\") end += 2;
        else if (text[end] === '"') {
          try {
            return { value: JSON.parse(text.slice(start, end + 1)), end: end + 1 };
          } catch {
            fail("has a double-quoted value with an escape the reader does not follow", at);
          }
        } else end += 1;
      }
    }
    return fail("has a quoted value that continues on the next line", at);
  };

  const flow = (text, at) => {
    let pos = 0;
    const bad = (why) => fail(`has a flow collection the reader does not follow (${why})`, at);
    const space = () => {
      while (pos < text.length && /\s/.test(text[pos])) pos += 1;
    };
    const scalar = (stops, key) => {
      space();
      if (text[pos] === '"' || text[pos] === "'") {
        const quoted = quotedAt(text, pos, at);
        pos = quoted.end;
        return quoted.value;
      }
      const begin = pos;
      while (pos < text.length && !stops.includes(text[pos])) {
        if (key && text[pos] === ":" && /^(?:[\s,}\]]|$)/.test(text.slice(pos + 1, pos + 2))) break;
        if (text[pos] === "#" && /\s/.test(text[pos - 1])) bad("a comment inside it");
        if ("[]{}".includes(text[pos])) bad("a bracket inside a value");
        pos += 1;
      }
      const value = text.slice(begin, pos).trim();
      if (/^[&*!]/.test(value)) bad("an anchor, alias or tag");
      return value;
    };
    const node = (stops) => {
      space();
      const open = text[pos];
      if (open !== "[" && open !== "{") return scalar(stops, false);
      const close = open === "[" ? "]" : "}";
      const collection = open === "[" ? [] : {};
      pos += 1;
      space();
      while (text[pos] !== close) {
        if (Array.isArray(collection)) collection.push(node([",", "]"]));
        else {
          const key = scalar([",", "}"], true);
          space();
          if (text[pos] !== ":") bad("a key without a value");
          pos += 1;
          if (key === "__proto__" || Object.hasOwn(collection, key)) bad(`the key ${key} twice`);
          collection[key] = node([",", "}"]);
        }
        space();
        if (text[pos] === ",") {
          pos += 1;
          space();
        } else if (text[pos] !== close) bad(`an unclosed ${open}`);
      }
      pos += 1;
      return collection;
    };
    const value = node([]);
    space();
    if (pos < text.length && text[pos] !== "#") bad("text after it");
    return value;
  };

  const blockScalar = (indent, header, at) => {
    const match = /^([|>])(?:([+-])([1-9])?|([1-9])([+-])?)?\s*(?:#.*)?$/.exec(header);
    if (!match) fail("has a block scalar header the reader does not follow", at);
    const chomp = match[2] ?? match[5] ?? "";
    const digit = match[3] ?? match[4];
    let content = digit ? indent + Number(digit) : null;
    const body = [];
    while (index < lines.length) {
      const line = lines[index];
      // A blank line keeps the spaces beyond the block's indentation, as YAML does.
      if (line.trim() === "")
        body.push(content !== null && line.length > content ? line.slice(content) : "");
      else {
        const own = indentOf(line);
        if (own <= indent) break;
        content ??= own;
        if (own < content) fail("is indented less than the block scalar it belongs to");
        body.push(line.slice(content));
      }
      index += 1;
    }
    let trailing = 0;
    while (body.length > 0 && body.at(-1) === "") {
      body.pop();
      trailing += 1;
    }
    if (body.length === 0) return chomp === "+" ? "\n".repeat(trailing) : "";
    let value = body[0];
    for (let at = 1; at < body.length; at += 1) {
      const line = body[at];
      const previous = body[at - 1];
      if (match[1] === "|") value += `\n${line}`;
      else if (line === "") value += "\n";
      else if (previous === "") value += line;
      else if (line.startsWith(" ") || previous.startsWith(" ")) value += `\n${line}`;
      else value += ` ${line}`;
    }
    if (chomp === "-") return value;
    return chomp === "+" ? `${value}\n${"\n".repeat(trailing)}` : `${value}\n`;
  };

  // A flow collection from `first` on, through the more indented lines until its brackets
  // close, as formatters write long lists; comments are dropped before the lines are joined.
  const flowFrom = (first, indent, at) => {
    let text = "";
    let depth = 0;
    let quote = null;
    for (let line = first; ;) {
      let end = line.length;
      for (let k = 0; k < line.length; k += 1) {
        const char = line[k];
        if (quote === "'" && char === "'" && line[k + 1] === "'") k += 1;
        else if (quote === '"' && char === "\\") k += 1;
        else if (quote !== null) quote = char === quote ? null : quote;
        else if (char === '"' || char === "'") quote = char;
        else if (char === "#" && (k === 0 || /\s/.test(line[k - 1]))) {
          end = k;
          break;
        } else if (char === "[" || char === "{") depth += 1;
        else if (char === "]" || char === "}") depth -= 1;
      }
      text += ` ${line.slice(0, end)}`;
      if (depth <= 0 || quote !== null) break;
      if (
        index >= lines.length ||
        (lines[index].trim() !== "" && indentOf(lines[index]) <= indent)
      ) {
        fail("has a flow collection that is not closed", at);
      }
      line = lines[index];
      index += 1;
    }
    return flow(text.trim(), at);
  };

  // A key's or item's value: on its own line (`rest`) or in the more indented lines after it.
  const value = (indent, rest, at) => {
    const text = rest.trim();
    if (text === "" || text.startsWith("#")) {
      skip();
      if (index < lines.length) {
        const own = indentOf(lines[index]);
        if (own > indent && /^[[{]/.test(lines[index].slice(own))) {
          index += 1;
          return flowFrom(lines[index - 1].slice(own), indent, index - 1);
        }
        if (own > indent) return node(own);
        if (own === indent && YAML_ITEM.test(lines[index].slice(own))) return sequence(own);
      }
      return null;
    }
    if (/^[&*!]/.test(text))
      fail("uses an anchor, alias or tag, which the reader does not follow", at);
    if (/^[|>]/.test(text)) return blockScalar(indent, text, at);
    if (text.startsWith("[") || text.startsWith("{")) return flowFrom(text, indent, at);
    if (text.startsWith('"') || text.startsWith("'")) {
      const quoted = quotedAt(text, 0, at);
      if (!/^(?:\s+#.*|\s*)$/.test(text.slice(quoted.end)))
        fail("has text after a quoted value", at);
      return quoted.value;
    }
    let plain = text.replace(/\s+#.*$/, "");
    while (index < lines.length && lines[index].trim() !== "" && indentOf(lines[index]) > indent) {
      const next = lines[index].trim();
      if (next.startsWith("#")) break;
      if (/:(?:\s|$)/.test(next)) fail("continues a value on a line that reads as a key");
      plain += ` ${next.replace(/\s+#.*$/, "")}`;
      index += 1;
    }
    return plain;
  };

  const mapping = (indent) => {
    const map = {};
    const at = new Map();
    YAML_LINES.set(map, at);
    for (skip(); index < lines.length; skip()) {
      const own = indentOf(lines[index]);
      if (own < indent) break;
      if (own > indent) fail("is indented more than the keys before it");
      const content = lines[index].slice(indent);
      if (/^(?:---|\.\.\.)(?:\s|$)/.test(content)) fail("starts a second YAML document");
      if (YAML_ITEM.test(content)) fail("is a list item where a key was expected");
      const entry = yamlKey(content);
      if (!entry) fail("is neither a key nor a list item");
      if (entry.key === "<<") fail("uses a merge key (<<), which the reader does not follow");
      if (entry.key === "__proto__" || Object.hasOwn(map, entry.key)) {
        fail(`repeats the key ${entry.key}`);
      }
      at.set(entry.key, index + 1);
      const line = index;
      index += 1;
      map[entry.key] = value(indent, entry.rest, line);
    }
    return map;
  };

  const sequence = (indent) => {
    const list = [];
    const at = new Map();
    YAML_LINES.set(list, at);
    for (skip(); index < lines.length; skip()) {
      const own = indentOf(lines[index]);
      if (own < indent) break;
      if (own > indent) fail("is indented more than the list items before it");
      const content = lines[index].slice(indent);
      if (!YAML_ITEM.test(content)) break;
      at.set(list.length, index + 1);
      const after = content.slice(1);
      const rest = after.trim();
      if (YAML_ITEM.test(rest) || yamlKey(rest)) {
        // The item's first key, or nested item, sits on the dash line: read it at its column.
        const column = indent + 1 + (after.length - after.trimStart().length);
        lines[index] = " ".repeat(column) + after.trimStart();
        list.push(node(column));
      } else {
        const line = index;
        index += 1;
        list.push(value(indent, rest, line));
      }
    }
    return list;
  };

  const node = (indent) =>
    YAML_ITEM.test(lines[index].slice(indent)) ? sequence(indent) : mapping(indent);

  skip();
  if (index < lines.length && lines[index].startsWith("%")) fail("starts with a YAML directive");
  if (index < lines.length && /^---(?:\s|$)/.test(lines[index])) {
    if (!/^---\s*(?:#.*)?$/.test(lines[index])) fail("has a value on the document marker line");
    index += 1;
    skip();
  }
  if (index >= lines.length) return null;
  const document = node(indentOf(lines[index]));
  skip();
  if (index < lines.length) {
    fail(
      /^(?:---|\.\.\.)(?:\s|$)/.test(lines[index])
        ? "starts a second YAML document"
        : "is indented less than the first line",
    );
  }
  return document;
}

/** Whether a workflow value is absent or false, as continue-on-error must be. */
function unsetOrFalse(value) {
  return value === undefined || value === null || /^(?:false|\$\{\{\s*false\s*\}\})$/.test(value);
}

/** Whether an `if:` is absent or the default success(). */
function runsOnSuccess(value) {
  return (
    value === undefined || value === null || /^(?:\$\{\{\s*)?success\(\)(?:\s*\}\})?$/.test(value)
  );
}

/** The events a workflow's `on:` names. */
function workflowEvents(document) {
  const on = document.on;
  if (typeof on === "string") return [on];
  if (Array.isArray(on)) return on.filter((event) => typeof event === "string");
  return isPlainObject(on) ? Object.keys(on) : [];
}

/**
 * The workflows under .github/workflows that the reader can follow. A file it cannot read or
 * follow is a finding when its text names one of `jobs` or calls a local workflow, since it may
 * define or reach a quality job; any other such file is left to the checks it concerns.
 */
function readWorkflows(root, id, jobs, findings) {
  const dir = path.join(root, ".github", "workflows");
  let names = [];
  try {
    names = fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    // No workflows.
  }
  const workflows = [];
  for (const name of names) {
    const rel = `.github/workflows/${name}`;
    const text = readSmallText(path.join(dir, name), MAX_TEXT_BYTES);
    if (text === null) {
      findings.push({
        id,
        path: rel,
        line: 1,
        message:
          "cannot be read, so the check cannot tell whether it defines or calls a quality job",
      });
      continue;
    }
    const relevant =
      jobs.some((job) => text.includes(job)) || text.includes("./.github/workflows/");
    try {
      const document = readWorkflowYaml(text);
      if (isPlainObject(document)) workflows.push({ name, rel, document });
      else if (relevant) {
        findings.push({ id, path: rel, line: 1, message: "is not a mapping of workflow keys" });
      }
    } catch (error) {
      if (!(error instanceof WorkflowSyntaxError)) throw error;
      if (relevant) {
        findings.push({
          id,
          path: rel,
          line: error.line,
          message: `${error.message}, so the check cannot read the quality job it defines or calls`,
        });
      }
    }
  }
  return workflows;
}

/** What keeps one step that runs composer audit from being the blocking audit. */
function auditStepProblems(step, line) {
  const problems = [];
  const at = (key) => yamlLine(step, key, line);
  const command = step.run.trim();
  const words = command.split(/ +/);
  if (!/^[\w =.,-]+$/.test(command) || words[0] !== "composer" || words[1] !== "audit") {
    problems.push({
      line: at("run"),
      message:
        "a step runs composer audit inside a longer command; the audit step must run composer audit --locked --no-dev and nothing else, so nothing can change its exit code",
    });
  } else {
    if (!words.includes("--locked")) {
      problems.push({
        line: at("run"),
        message:
          "the audit step does not pass --locked, so it audits the installed packages, which can be none, instead of composer.lock",
      });
    }
    const other = words.slice(2).filter((word) => !COMPOSER_AUDIT_FLAGS.has(word));
    if (other.length > 0) {
      problems.push({
        line: at("run"),
        message: `the audit step passes ${other.join(" ")}; it takes only --locked, --no-dev and output flags, and an exception is a dated allowlist entry, never a narrower audit`,
      });
    }
  }
  if (!unsetOrFalse(step["continue-on-error"])) {
    problems.push({
      line: at("continue-on-error"),
      message:
        "the audit step sets continue-on-error, so a vulnerable dependency does not fail the run",
    });
  }
  if (!runsOnSuccess(step.if)) {
    problems.push({
      line: at("if"),
      message: "the audit step has an if: condition, so a run can skip it",
    });
  }
  if (step.shell !== undefined && step.shell !== null && !BUILTIN_SHELL.test(step.shell)) {
    problems.push({
      line: at("shell"),
      message: "the audit step runs in a custom shell, which decides its exit code",
    });
  }
  if (step["working-directory"] !== undefined) {
    problems.push({
      line: at("working-directory"),
      message:
        "the audit step sets its own working-directory, so it can audit another lockfile than the app's",
    });
  }
  if (isPlainObject(step.env) && Object.hasOwn(step.env, "COMPOSER")) {
    problems.push({
      line: yamlLine(step.env, "COMPOSER", at("env")),
      message: "the audit step sets COMPOSER, so it audits another composer.json than the app's",
    });
  }
  return problems;
}

/** The findings for one track's quality job across the workflows. */
function qualityAuditFindings(id, jobId, workflows) {
  const defining = workflows.filter(
    ({ document }) => isPlainObject(document.jobs) && Object.hasOwn(document.jobs, jobId),
  );
  if (defining.length === 0) {
    return [
      {
        id,
        path: ".github/workflows",
        line: 1,
        message: `has no ${jobId} job, so nothing runs composer audit --locked --no-dev; add the kit's quality workflows, laravel.yml and quality.yml`,
      },
    ];
  }
  const findings = [];
  for (const workflow of defining) {
    const { document, rel } = workflow;
    const job = document.jobs[jobId];
    const jobLine = yamlLine(document.jobs, jobId);
    const add = (line, message) => findings.push({ id, path: rel, line, message });
    if (!isPlainObject(job)) {
      add(jobLine, `the ${jobId} job is not a mapping`);
      continue;
    }
    if (job.uses !== undefined) {
      add(
        yamlLine(job, "uses", jobLine),
        `the ${jobId} job calls another workflow, so the check cannot see whether it runs composer audit`,
      );
      continue;
    }
    if (!unsetOrFalse(job["continue-on-error"])) {
      add(
        yamlLine(job, "continue-on-error", jobLine),
        `the ${jobId} job sets continue-on-error, so a vulnerable dependency does not fail the run`,
      );
    }
    if (!runsOnSuccess(job.if)) {
      add(
        yamlLine(job, "if", jobLine),
        `the ${jobId} job has an if: condition, so a run can skip it`,
      );
    }
    for (const [scope, owner] of [
      ["the workflow", document],
      [`the ${jobId} job`, job],
    ]) {
      if (isPlainObject(owner.env) && Object.hasOwn(owner.env, "COMPOSER")) {
        add(
          yamlLine(owner.env, "COMPOSER"),
          `${scope} sets COMPOSER, so composer audit reads another composer.json than the app's`,
        );
      }
      const shell =
        isPlainObject(owner.defaults) && isPlainObject(owner.defaults.run)
          ? owner.defaults.run.shell
          : undefined;
      if (typeof shell === "string" && !BUILTIN_SHELL.test(shell)) {
        add(
          yamlLine(owner.defaults.run, "shell"),
          `${scope} runs its steps in a custom shell, which decides the audit's exit code`,
        );
      }
    }
    const steps = Array.isArray(job.steps) ? job.steps : [];
    const audits = steps.flatMap((step, index) =>
      isPlainObject(step) &&
      typeof step.run === "string" &&
      /\bcomposer\b[\s\S]*\baudit\b/.test(step.run)
        ? [auditStepProblems(step, yamlLine(job.steps, index, jobLine))]
        : [],
    );
    if (audits.length === 0) {
      add(
        yamlLine(job, "steps", jobLine),
        `the ${jobId} job has no step that runs composer audit --locked --no-dev`,
      );
    } else if (audits.every((problems) => problems.length > 0)) {
      for (const problem of audits.flat()) add(problem.line, problem.message);
    }
    const events = workflowEvents(document);
    if (events.includes("pull_request")) continue;
    const reached =
      events.includes("workflow_call") &&
      workflows.some(
        (caller) =>
          workflowEvents(caller.document).includes("pull_request") &&
          isPlainObject(caller.document.jobs) &&
          Object.values(caller.document.jobs).some(
            (call) =>
              isPlainObject(call) &&
              typeof call.uses === "string" &&
              call.uses.trim() === `./.github/workflows/${workflow.name}` &&
              unsetOrFalse(call["continue-on-error"]) &&
              runsOnSuccess(call.if),
          ),
      );
    if (!reached) {
      add(
        yamlLine(document, "on"),
        `no pull request runs the ${jobId} job: this workflow does not run on pull_request, and no workflow that does calls it without an if: condition or continue-on-error`,
      );
    }
  }
  return findings;
}

/**
 * check-workflows (CI-008): the `quality-audit` sub-check fails unless the quality job of each
 * declared track whose kit ships a workflow (Laravel today) runs `composer audit --locked` as a
 * step of its own, with nothing around it that can change its exit code, its lockfile or whether
 * it runs, in a workflow that every pull request reaches directly or through a local
 * workflow_call.
 *
 * @param {{ root: string, subCheck?: string | null }} options
 * @returns {CheckResult}
 */
export function checkWorkflows({ root, subCheck = null }) {
  const check = "check-workflows";
  selectSubChecks(check, WORKFLOWS_SUB_CHECKS, subCheck);
  const id = `${check}:quality-audit`;
  const findings = [];
  const manifest = readManifestQuietly(root);
  const tracks = Array.isArray(manifest?.tracks)
    ? manifest.tracks.filter((track) => typeof track === "string")
    : detectTracks(root).tracks;
  const jobs = tracks
    .filter((track) => Object.hasOwn(QUALITY_JOBS, track))
    .map((track) => QUALITY_JOBS[track]);
  const workflows = jobs.length === 0 ? [] : readWorkflows(root, id, jobs, findings);
  for (const jobId of jobs) findings.push(...qualityAuditFindings(id, jobId, workflows));
  const sorted = sortFindings(findings);
  const scope = subCheck === null ? check : id;
  let summary;
  if (jobs.length === 0)
    summary = `${scope}: no track with a kit quality workflow; nothing to check`;
  else if (sorted.length > 0) summary = `${scope}: ${plural(sorted.length, "problem")}`;
  else {
    summary = `${scope}: ${jobs.join(", ")} runs a blocking audit of composer.lock on every pull request`;
  }
  return { findings: sorted, summary, details: { tracks, jobs, workflows: workflows.length } };
}

// ---------------------------------------------------------------------------------------------
// Doctor
// ---------------------------------------------------------------------------------------------

/** Oldest Node.js release the kit supports. */
export const NODE_FLOOR = "22.13.0";

/** Claude Code release that added exec-form hook `args`, which every hook of the plugin uses. */
export const CLAUDE_EXEC_FORM_HOOKS = "2.1.139";

/** Oldest PHP release Laravel 13 installs on. */
export const LARAVEL_PHP_FLOOR = "8.3.0";

/** Markers of the managed block in CLAUDE.md. */
export const BLOCK_BEGIN = "<!-- cross-stack-standard:begin -->";
export const BLOCK_END = "<!-- cross-stack-standard:end -->";

/** The managed block, with any AGENTS.md that CLAUDE.md imports, stays under this many lines. */
export const CONTEXT_BUDGET_LINES = 200;

/** The plugin's install id and its marketplace name. */
export const PLUGIN_ID = "cross-stack-standard@cross-stack-standard";
export const MARKETPLACE_NAME = "cross-stack-standard";

/** Environment variable that turns every hook of the plugin off. */
export const OPT_OUT_ENV = "CROSS_STACK_STANDARD_DISABLE";

/** Memory files searched for the opt-out line, relative to each searched directory. */
export const MEMORY_FILES = Object.freeze(["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"]);

/** Where lefthook looks for its configuration. */
export const LEFTHOOK_CONFIGS = Object.freeze(
  ["", ".", ".config/"].flatMap((prefix) =>
    ["yml", "yaml", "toml", "json", "jsonc"].map((ext) =>
      prefix === "." ? `.lefthook.${ext}` : `${prefix}lefthook.${ext}`,
    ),
  ),
);

/** Candidate files for the managed block, in the order they are searched. */
const BLOCK_HOSTS = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"];

const MAX_TEXT_BYTES = 1024 * 1024;
const TOOL_TIMEOUT_MS = 10_000;
const TOOL_ENV = Object.freeze({
  // Keep `claude --version` from starting update checks or other background traffic.
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  DISABLE_AUTOUPDATER: "1",
  NO_COLOR: "1",
});
const GIT_HOOK_NAMES = new Set([
  "applypatch-msg",
  "pre-applypatch",
  "post-applypatch",
  "pre-commit",
  "pre-merge-commit",
  "prepare-commit-msg",
  "commit-msg",
  "post-commit",
  "pre-rebase",
  "post-checkout",
  "post-merge",
  "pre-push",
  "post-rewrite",
]);
const TRUE_WORDS = new Set(["1", "true", "yes", "on"]);

/**
 * @typedef {object} ToolRun
 * @property {boolean} found  False when the program could not be started (not on PATH, or on
 *   Windows only as a .cmd/.bat shim, which Node.js does not start without a shell).
 * @property {number | null} status  Exit code; null when it timed out or was not found.
 * @property {string} stdout
 * @property {string} stderr
 */

/**
 * Starts a local program without a shell and captures its output (10 s limit).
 *
 * @param {string} command
 * @param {string[]} args
 * @param {{ cwd: string }} options
 * @returns {ToolRun}
 */
export function runTool(command, args, { cwd }) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: "utf8",
    timeout: TOOL_TIMEOUT_MS,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...TOOL_ENV },
  });
  if (result.error && result.error.code !== "ETIMEDOUT") {
    return { found: false, status: null, stdout: "", stderr: "" };
  }
  return {
    found: true,
    status: result.status,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? "",
  };
}

/** The first `major.minor.patch` in a text, or null. */
function firstVersion(text) {
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(text);
  return match ? `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}` : null;
}

function firstLine(text) {
  return text.trim().split(/\r?\n/)[0] ?? "";
}

function countLines(text) {
  if (text === "") return 0;
  const lines = text.split(/\r\n|\n|\r/);
  return text.endsWith("\n") || text.endsWith("\r") ? lines.length - 1 : lines.length;
}

/** An opening or closing code fence (backticks or tildes, three or more). */
const FENCE = /^[\t >]*(`{3,}|~{3,})(.*)$/;

/**
 * Lines of Markdown with those inside fenced code blocks marked, so markers and imports shown as
 * examples in a code block do not count.
 *
 * @param {string} text
 * @returns {Array<{ text: string, number: number, fenced: boolean }>}
 */
function markdownLines(text) {
  let fence = null;
  return text.split(/\r\n|\n|\r/).map((line, index) => {
    const match = FENCE.exec(line);
    const entry = { text: line, number: index + 1, fenced: true };
    if (fence !== null) {
      if (
        match !== null &&
        match[1][0] === fence[0] &&
        match[1].length >= fence.length &&
        match[2].trim() === ""
      ) {
        fence = null;
      }
      return entry;
    }
    // A backtick fence's info string cannot contain a backtick; such a line is inline code.
    if (match !== null && !(match[1][0] === "`" && match[2].includes("`"))) {
      fence = match[1];
      return entry;
    }
    return { ...entry, fenced: false };
  });
}

// The opt-out line as the plugin's hooks read it: a whole line with optional indentation, quote,
// list or heading markers, the words with optional backticks or emphasis, any letter case and an
// optional final full stop. Kept in step with the hooks' opt-out guard, and like it matched by a
// hand-written scanner with no backtracking: a regular expression with several adjacent optional
// whitespace runs takes cubic time on a long line of spaces, and this tool must never stall.
const OPT_OUT_WORDS = "cross-stack-standard";
const MAX_OPT_OUT_LINE_CHARS = 512;
const OPT_OUT_WORDS_AT = /cross-stack-standard/iy;
const OPT_OUT_VALUE_AT = /declined/iy;
const OPT_OUT_RUN = Object.freeze({
  indent: /[\t >]*/y,
  space: /[\t ]*/y,
  wrap: /[`*_]*/y,
  hash: /#*/y,
  digits: /[0-9]*/y,
});

/** The index just past the run of `run` (a sticky single-class pattern) that starts at `index`. */
function skipRun(text, index, run) {
  run.lastIndex = index;
  run.test(text);
  return run.lastIndex;
}

/** The index just past `literal` (a sticky pattern) when it starts at `index`, else -1. */
function literalAt(text, index, literal) {
  literal.lastIndex = index;
  return literal.test(text) ? literal.lastIndex : -1;
}

/** Skips one list or heading marker followed by at least one space or tab, else returns `start`. */
function skipListMarker(text, start) {
  let position = start;
  const char = text[position];
  if (char === "#") {
    position = skipRun(text, position, OPT_OUT_RUN.hash);
    if (position - start > 6) return start;
  } else if (char === "-" || char === "*" || char === "+") {
    position += 1;
  } else {
    position = skipRun(text, position, OPT_OUT_RUN.digits);
    const digits = position - start;
    if (digits === 0 || digits > 9 || (text[position] !== "." && text[position] !== ")")) {
      return start;
    }
    position += 1;
  }
  const after = skipRun(text, position, OPT_OUT_RUN.space);
  return after > position ? after : start;
}

/**
 * Whether one line states the opt-out. Linear in the line's length.
 *
 * @param {string} line
 * @returns {boolean}
 */
export function isOptOutLine(line) {
  if (line.length > MAX_OPT_OUT_LINE_CHARS) return false;
  if (line.toLowerCase().indexOf(OPT_OUT_WORDS) === -1) return false;
  let position = skipListMarker(line, skipRun(line, 0, OPT_OUT_RUN.indent));
  const wrapThenSpace = () => {
    position = skipRun(line, skipRun(line, position, OPT_OUT_RUN.wrap), OPT_OUT_RUN.space);
  };
  wrapThenSpace();
  position = literalAt(line, position, OPT_OUT_WORDS_AT);
  if (position === -1) return false;
  wrapThenSpace();
  if (line[position] !== ":") return false;
  position += 1;
  wrapThenSpace();
  position = literalAt(line, position, OPT_OUT_VALUE_AT);
  if (position === -1) return false;
  wrapThenSpace();
  if (line[position] === ".") position += 1;
  return skipRun(line, position, OPT_OUT_RUN.space) === line.length;
}

/**
 * The 1-based line of the first opt-out line outside fenced code blocks, or 0.
 *
 * @param {string} text Markdown.
 * @returns {number}
 */
export function findOptOutLine(text) {
  if (!/cross-stack-standard/i.test(text)) return 0;
  const line = markdownLines(text).find((entry) => !entry.fenced && isOptOutLine(entry.text));
  return line ? line.number : 0;
}

/**
 * Directories searched for the opt-out line: the working directory and each parent up to the
 * project root when the working directory is inside the project, otherwise the root alone.
 */
function optOutSearchDirs(root, cwd) {
  const relative = path.relative(root, path.resolve(cwd));
  if (relative.startsWith("..") || path.isAbsolute(relative)) return [root];
  const dirs = [];
  let current = path.resolve(cwd);
  for (;;) {
    dirs.push(current);
    if (current === root) return dirs;
    const parent = path.dirname(current);
    if (parent === current) return dirs;
    current = parent;
  }
}

function readJsonQuietly(file) {
  const text = readSmallText(file, MAX_TEXT_BYTES);
  if (text === null) return null;
  const parsed = parseJsonWithLines(text);
  return parsed.ok ? parsed.value : null;
}

/**
 * @typedef {object} DoctorCheck
 * @property {string} id
 * @property {"ok" | "warn" | "fail" | "skip"} status
 * @property {string} message
 * @property {string} [rule]  The registry rule this diagnostic relates to.
 */

function checkNode(nodeVersion) {
  const version = firstVersion(nodeVersion);
  if (version !== null && compareVersions(version, NODE_FLOOR) >= 0) {
    return {
      id: "node",
      status: "ok",
      message: `Node.js ${version} (the kit needs ${NODE_FLOOR} or later)`,
    };
  }
  return {
    id: "node",
    status: "fail",
    message: `Node.js ${version ?? nodeVersion} is older than ${NODE_FLOOR}, the oldest release the kit supports`,
  };
}

function checkGit(exec, root) {
  const run = exec("git", ["--version"], { cwd: root });
  if (!run.found || run.status !== 0) {
    return {
      id: "git",
      status: "fail",
      message:
        "git is not on PATH; the Standard's commit hooks need it, and without it the Stop hook " +
        "detects changes with a slower file walk",
    };
  }
  return { id: "git", status: "ok", message: firstLine(run.stdout) };
}

function checkClaude(exec, root) {
  const run = exec("claude", ["--version"], { cwd: root });
  if (!run.found) {
    return {
      id: "claude",
      status: "skip",
      message:
        "the Claude Code CLI was not found on PATH (on Windows a .cmd shim is not started); " +
        "the project's checks do not need it",
    };
  }
  const version = run.status === 0 ? firstVersion(run.stdout) : null;
  if (version === null) {
    return {
      id: "claude",
      status: "warn",
      message: "`claude --version` did not report a version",
    };
  }
  if (compareVersions(version, CLAUDE_EXEC_FORM_HOOKS) < 0) {
    return {
      id: "claude",
      status: "warn",
      message:
        `Claude Code ${version}: the plugin's hooks use exec-form "args", added in ` +
        `${CLAUDE_EXEC_FORM_HOOKS}; update Claude Code`,
    };
  }
  return {
    id: "claude",
    status: "ok",
    message: `Claude Code ${version} (a minimum supported version is not documented yet)`,
  };
}

function checkManifest(root) {
  const result = checkStandardConfig({ root });
  if (result.findings.length === 0) {
    return { id: "manifest", status: "ok", message: result.summary, rule: "PROC-001" };
  }
  const shown = result.findings.slice(0, 3).map((finding) => formatFinding(finding));
  const more = result.findings.length > 3 ? ` (+${result.findings.length - 3} more)` : "";
  return {
    id: "manifest",
    status: "fail",
    message: `${shown.join("; ")}${more}`,
    rule: "PROC-001",
  };
}

function checkOptOut(root, env, cwd) {
  const id = "opt-out";
  const switchValue = String(env[OPT_OUT_ENV] ?? "");
  if (TRUE_WORDS.has(switchValue.trim().toLowerCase())) {
    return {
      id,
      status: "warn",
      message: `the hooks are off: ${OPT_OUT_ENV} is set in the environment`,
    };
  }
  const manifest = readJsonQuietly(path.join(root, ...MANIFEST_PATH.split("/")));
  if (isPlainObject(manifest) && manifest.disabled === true) {
    return {
      id,
      status: "warn",
      message: `the hooks are off: "disabled": true in ${MANIFEST_PATH}`,
    };
  }
  for (const dir of optOutSearchDirs(root, cwd)) {
    for (const name of MEMORY_FILES) {
      const file = path.join(dir, ...name.split("/"));
      const text = readSmallText(file, MAX_TEXT_BYTES);
      if (text === null) continue;
      const line = findOptOutLine(text);
      if (line > 0) {
        return {
          id,
          status: "warn",
          message: `the hooks are off: ${relativeToRoot(root, file)}:${line} holds the opt-out line`,
        };
      }
    }
  }
  for (const name of [".claude/settings.local.json", ".claude/settings.json"]) {
    const settings = readJsonQuietly(path.join(root, ...name.split("/")));
    if (isPlainObject(settings?.enabledPlugins) && settings.enabledPlugins[PLUGIN_ID] === false) {
      return {
        id,
        status: "warn",
        message: `the plugin is off: ${name} sets "${PLUGIN_ID}" to false under enabledPlugins`,
      };
    }
  }
  return { id, status: "ok", message: "not opted out; the hooks run" };
}

/** Finds the managed block: its host file and line range, or a problem. */
function findManagedBlock(root) {
  for (const host of BLOCK_HOSTS) {
    const text = readSmallText(path.join(root, ...host.split("/")), MAX_TEXT_BYTES);
    if (text === null) continue;
    const lines = markdownLines(text).filter((line) => !line.fenced);
    const begins = lines.filter((line) => line.text.trim() === BLOCK_BEGIN);
    const ends = lines.filter((line) => line.text.trim() === BLOCK_END);
    if (begins.length === 0 && ends.length === 0) continue;
    if (begins.length !== 1 || ends.length !== 1 || ends[0].number < begins[0].number) {
      return {
        host,
        text,
        problem: `${host} must hold exactly one begin marker followed by one end marker`,
      };
    }
    return { host, text, begin: begins[0].number, end: ends[0].number };
  }
  return null;
}

/** AGENTS.md files a memory file imports with an `@path` line, relative to the root. */
function importedAgentsFiles(root, host, text) {
  const hostDir = path.dirname(path.join(root, ...host.split("/")));
  const found = new Set();
  for (const line of markdownLines(text)) {
    if (line.fenced) continue;
    const match = /^@(\S+)$/.exec(line.text.trim());
    if (!match || match[1].startsWith("~") || path.posix.basename(match[1]) !== "AGENTS.md") {
      continue;
    }
    const target = path.resolve(hostDir, match[1]);
    const relative = relativeToRoot(root, target);
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
    found.add(relative);
  }
  return [...found];
}

function checkContextBudget(root) {
  const id = "context-budget";
  const rule = "PROC-029";
  const block = findManagedBlock(root);
  if (block === null) {
    return {
      id,
      status: "fail",
      message:
        "no managed block (the cross-stack-standard begin and end markers) in CLAUDE.md; " +
        "run /cross-stack-standard:adopt",
      rule,
    };
  }
  if (block.problem) return { id, status: "fail", message: block.problem, rule };

  const blockLines = block.end - block.begin + 1;
  const parts = [`${block.host} block ${blockLines}`];
  let total = blockLines;
  const importers = ["CLAUDE.md", ".claude/CLAUDE.md"];
  const imported = new Set();
  for (const importer of importers) {
    const text =
      importer === block.host
        ? block.text
        : readSmallText(path.join(root, ...importer.split("/")), MAX_TEXT_BYTES);
    if (text === null) continue;
    for (const file of importedAgentsFiles(root, importer, text)) imported.add(file);
  }
  for (const file of [...imported].sort()) {
    const text = readSmallText(path.join(root, ...file.split("/")), MAX_TEXT_BYTES);
    if (text === null) continue;
    const lines = countLines(text);
    if (file === block.host) {
      // The block lives in the imported AGENTS.md: the whole file is loaded, block included.
      total = lines;
      parts[0] = `${file} (with the block) ${lines}`;
    } else {
      total += lines;
      parts.push(`imported ${file} ${lines}`);
    }
  }
  const detail = `${parts.join(" + ")} = ${plural(total, "line")}`;
  if (total >= CONTEXT_BUDGET_LINES) {
    return {
      id,
      status: "fail",
      message: `${detail}; keep it under ${CONTEXT_BUDGET_LINES} and move detail into .claude/rules/`,
      rule,
    };
  }
  return { id, status: "ok", message: `${detail} (under ${CONTEXT_BUDGET_LINES})`, rule };
}

function checkRulesFiles(root, tracks) {
  const id = "rules-files";
  if (tracks.length === 0) {
    return { id, status: "skip", message: "no track declared or detected" };
  }
  const missing = tracks.filter((track) => {
    try {
      return !fs.statSync(path.join(root, ".claude", "rules", `${track}.md`)).isFile();
    } catch {
      return true;
    }
  });
  if (missing.length > 0) {
    const files = missing.map((track) => `.claude/rules/${track}.md`).join(", ");
    return {
      id,
      status: "fail",
      message: `missing ${files}; run /cross-stack-standard:adopt to copy the path-scoped rules`,
    };
  }
  const files = tracks.map((track) => `.claude/rules/${track}.md`).join(", ");
  return { id, status: "ok", message: `${files} present` };
}

function checkPluginEnabled(root) {
  const id = "plugin-enabled";
  const rule = "PROC-004";
  const settings = readJsonQuietly(path.join(root, ".claude", "settings.json"));
  const marketplace =
    isPlainObject(settings?.extraKnownMarketplaces) &&
    isPlainObject(settings.extraKnownMarketplaces[MARKETPLACE_NAME]);
  const enabled =
    isPlainObject(settings?.enabledPlugins) && settings.enabledPlugins[PLUGIN_ID] === true;
  if (marketplace && enabled) {
    return {
      id,
      status: "ok",
      message: `.claude/settings.json registers the marketplace and enables ${PLUGIN_ID}`,
      rule,
    };
  }
  const missing = [
    ...(marketplace ? [] : [`extraKnownMarketplaces.${MARKETPLACE_NAME}`]),
    ...(enabled ? [] : [`enabledPlugins["${PLUGIN_ID}"]: true`]),
  ];
  return {
    id,
    status: "warn",
    message: `.claude/settings.json lacks ${missing.join(" and ")}, so contributors do not all load the plugin`,
    rule,
  };
}

/** Git hook names a lefthook configuration defines (a light reading of its top-level keys). */
function lefthookHookNames(file, text) {
  const names = new Set();
  if (/\.jsonc?$/.test(file)) {
    const withoutComments = text.replace(/^\s*\/\/.*$/gm, "");
    try {
      const parsed = JSON.parse(withoutComments);
      if (isPlainObject(parsed)) for (const key of Object.keys(parsed)) names.add(key);
    } catch {
      // Unreadable: fall back to the default below.
    }
  } else if (file.endsWith(".toml")) {
    for (const match of text.matchAll(/^\[([a-z-]+)\]\s*$/gm)) names.add(match[1]);
  } else {
    for (const match of text.matchAll(/^([a-z][a-z-]*)\s*:/gm)) names.add(match[1]);
  }
  const hooks = [...names].filter((name) => GIT_HOOK_NAMES.has(name)).sort();
  return hooks.length > 0 ? hooks : ["pre-commit"];
}

function checkPreCommit(root, exec, gitFound) {
  const id = "pre-commit";
  const rule = "CI-015";
  const config = LEFTHOOK_CONFIGS.find((name) => {
    try {
      return fs.statSync(path.join(root, ...name.split("/"))).isFile();
    } catch {
      return false;
    }
  });
  if (config === undefined) {
    return { id, status: "skip", message: "no lefthook configuration in the project root", rule };
  }
  const hooks = lefthookHookNames(
    config,
    readSmallText(path.join(root, ...config.split("/")), MAX_TEXT_BYTES) ?? "",
  );

  let hooksDir = null;
  let hooksPathSetting = "";
  if (gitFound) {
    const inside = exec("git", ["rev-parse", "--is-inside-work-tree"], { cwd: root });
    if (inside.status !== 0 || inside.stdout.trim() !== "true") {
      return {
        id,
        status: "warn",
        message: `${config} is present but the project is not a git work tree, so no hooks can be installed`,
        rule,
      };
    }
    const gitPath = exec("git", ["rev-parse", "--git-path", "hooks"], { cwd: root });
    if (gitPath.status === 0 && gitPath.stdout.trim() !== "") {
      hooksDir = path.resolve(root, gitPath.stdout.trim());
    }
    const setting = exec("git", ["config", "--get", "core.hooksPath"], { cwd: root });
    if (setting.status === 0) hooksPathSetting = setting.stdout.trim();
  }
  if (hooksDir === null) hooksDir = path.join(root, ".git", "hooks");

  const missing = hooks.filter((hook) => {
    const text = readSmallText(path.join(hooksDir, hook), MAX_TEXT_BYTES);
    return text === null || !/lefthook/i.test(text);
  });
  if (missing.length > 0) {
    return {
      id,
      status: "fail",
      message:
        `${config} defines ${hooks.join(", ")} but lefthook has not installed ` +
        `${missing.join(", ")}; run lefthook install in the project`,
      rule,
    };
  }
  if (hooksPathSetting !== "") {
    return {
      id,
      status: "warn",
      message: `lefthook hooks are installed, but core.hooksPath is set (${hooksPathSetting}); the Standard expects it unset`,
      rule,
    };
  }
  return {
    id,
    status: "ok",
    message: `lefthook installed ${hooks.join(", ")} from ${config}`,
    rule,
  };
}

/** Whether a composer.json or package.json defines `command` as a script the gate can run. */
function definesScript(file, command) {
  const scripts = readJsonQuietly(file)?.scripts;
  if (!isPlainObject(scripts) || !Object.hasOwn(scripts, command)) return false;
  const value = scripts[command];
  const steps = Array.isArray(value) ? value : [value];
  return steps.length > 0 && steps.every((step) => typeof step === "string" && step.trim() !== "");
}

/**
 * Whether the Stop gate has anything to run: the script the gate is set to (`check:fast` unless
 * `hooks.stop.command` names another) in the composer.json or package.json of a declared track's
 * directory. Without one the gate passes every turn unchecked, which is easy to miss.
 */
function checkStopGate(root, tracks) {
  const id = "stop-gate";
  const rule = "PROC-022";
  const manifest = readManifestQuietly(root);
  if (manifest === null) {
    return { id, status: "skip", message: "no manifest: the hooks run no project script", rule };
  }
  const stop = isPlainObject(manifest.hooks?.stop) ? manifest.hooks.stop : {};
  if (stop.enabled === false) {
    return {
      id,
      status: "warn",
      message: "hooks.stop.enabled is false: the Stop gate is off",
      rule,
    };
  }
  const command =
    typeof stop.command === "string" && stop.command.trim() !== ""
      ? stop.command.trim()
      : "check:fast";
  const dirs = [...new Set(tracks.flatMap((track) => trackRootDirs(manifest, track)))];
  if (dirs.length === 0) dirs.push(".");
  const runs = [];
  for (const dir of dirs.filter((entry) => isSafeProjectDir(entry))) {
    const at = (name) => path.join(root, ...dir.split("/"), name);
    const where = dir === "." ? "" : ` in ${dir}`;
    if (definesScript(at("composer.json"), command)) {
      runs.push(`composer run-script ${command}${where}`);
    }
    if (definesScript(at("package.json"), command)) runs.push(`npm run ${command}${where}`);
  }
  if (runs.length === 0) {
    return {
      id,
      status: "warn",
      message:
        `no ${command} script in ${dirs.map((dir) => (dir === "." ? "the project root" : dir)).join(", ")}: ` +
        "the Stop gate has nothing to run, so a turn ends unchecked; " +
        "/cross-stack-standard:adopt installs the script with the Laravel kit's files, and a web or mobile app defines its own until its kit has one",
      rule,
    };
  }
  return { id, status: "ok", message: `the Stop gate runs ${runs.join(", ")}`, rule };
}

function checkPhp(exec, root, tracks) {
  if (!tracks.includes("laravel")) {
    return { id: "php", status: "skip", message: "no laravel track" };
  }
  const run = exec("php", ["--version"], { cwd: root });
  const version = run.found && run.status === 0 ? firstVersion(run.stdout) : null;
  if (version === null) {
    return { id: "php", status: "warn", message: "php is not on PATH; the laravel track needs it" };
  }
  if (compareVersions(version, LARAVEL_PHP_FLOOR) < 0) {
    return {
      id: "php",
      status: "warn",
      message: `PHP ${version} is older than ${LARAVEL_PHP_FLOOR}, which Laravel 13 needs`,
    };
  }
  return { id: "php", status: "ok", message: `PHP ${version}` };
}

function checkComposer(exec, root, tracks) {
  if (!tracks.includes("laravel")) {
    return { id: "composer", status: "skip", message: "no laravel track" };
  }
  const run = exec("composer", ["--version"], { cwd: root });
  const version = run.found && run.status === 0 ? firstVersion(run.stdout) : null;
  if (version === null) {
    return {
      id: "composer",
      status: "warn",
      message: "composer is not on PATH (or only as a .bat shim); the laravel track needs it",
    };
  }
  return { id: "composer", status: "ok", message: `Composer ${version}` };
}

/**
 * @typedef {object} DoctorReport
 * @property {boolean} ok  False when any check failed; warnings do not fail.
 * @property {DoctorCheck[]} checks
 * @property {string} summary
 */

/**
 * Runs every doctor check. Offline: it reads project files and starts local programs only to read
 * their versions.
 *
 * @param {object} options
 * @param {string} options.root  Absolute project directory.
 * @param {Record<string, string | undefined>} [options.env]  Environment for the opt-out check.
 * @param {string} [options.nodeVersion]  Node.js version to judge (default: the running one).
 * @param {typeof runTool} [options.exec]  Starts a program (tests pass a fake).
 * @param {string} [options.cwd]  Working directory, for the opt-out search.
 * @returns {DoctorReport}
 */
export function runDoctor({
  root,
  env = process.env,
  nodeVersion = process.versions.node,
  exec = runTool,
  cwd = process.cwd(),
}) {
  const git = checkGit(exec, root);
  const manifest = checkManifest(root);
  const tracks = declaredTracks(root) ?? detectTracks(root).tracks;
  const checks = [
    checkNode(nodeVersion),
    git,
    checkClaude(exec, root),
    manifest,
    checkOptOut(root, env, cwd),
    checkContextBudget(root),
    checkRulesFiles(root, tracks),
    checkPluginEnabled(root),
    checkPreCommit(root, exec, git.status === "ok"),
    checkStopGate(root, tracks),
    checkPhp(exec, root, tracks),
    checkComposer(exec, root, tracks),
  ];
  const count = (status) => checks.filter((check) => check.status === status).length;
  const failed = count("fail");
  const summary =
    `doctor: ${failed} failed, ${plural(count("warn"), "warning")}, ` +
    `${count("ok")} passed, ${count("skip")} skipped`;
  return { ok: failed === 0, checks, summary };
}

/**
 * Formats a doctor report for people: one check per line, then the summary.
 *
 * @param {DoctorReport} report
 * @returns {string}
 */
export function formatDoctor(report) {
  const width = Math.max(...report.checks.map((check) => check.id.length)) + 2;
  const lines = report.checks.map((check) => {
    const rule = check.rule ? ` [${check.rule}]` : "";
    return `${check.status.padEnd(6)}${check.id.padEnd(width)}${check.message}${rule}`;
  });
  return [`cross-stack-standard ${GENERATED.version} doctor`, ...lines, report.summary].join("\n");
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

const INVOCATION = "node .cross-stack/bin/cross-stack.mjs";
const ROOT_HELP =
  "  --root <dir>    Project root (default: the project that contains .cross-stack/bin/).";
const JSON_HELP = "  --json          Print a machine-readable report on stdout.";
const TODAY_HELP = "  --today <date>  Treat <date> (YYYY-MM-DD, UTC) as today.";
const BASE_HELP =
  "  --base <rev>    Compare with this commit, such as the pull request's base branch.";
const HEAD_HELP = "  --head <rev>    Read this commit instead of the working tree (needs --base).";

/**
 * @typedef {object} Command
 * @property {string} name
 * @property {"check"|"info"|"report"} kind  Checks print findings and exit 1 when they find
 *   problems; info commands print text and exit 0; reports (doctor) print their own text or JSON
 *   and exit 1 when an item failed. Only checks are listed by `list-checks`.
 * @property {string} summary
 * @property {Record<string, {type: "string"|"boolean"}>} options  node:util parseArgs options.
 * @property {string[]} help  Option lines for `help <command>`.
 * @property {string} [positionals]  Usage text for positional arguments (none when absent).
 * @property {Record<string, string>} [subChecks]  Sub-checks by name, with a summary each: a
 *   check runs one alone when it is named as a positional argument, and `list-checks` lists it as
 *   `<check>:<sub-check>`.
 * @property {(values: Record<string, unknown>, positionals: string[]) =>
 *   CheckResult|string|{ ok: boolean, text: string, json: object }} run
 */

/**
 * The command table. Checks are listed by `list-checks` and their names are the gate IDs that
 * the Standard's rule registry refers to. New checks are added here.
 *
 * @type {ReadonlyArray<Command>}
 */
export const COMMANDS = Object.freeze([
  {
    name: "check-standard-config",
    kind: "check",
    summary: `Validate ${MANIFEST_PATH}: the schema, every detected stack covered, and its values.`,
    options: { root: { type: "string" }, json: { type: "boolean" } },
    help: [ROOT_HELP, JSON_HELP],
    positionals: "[sub-check]",
    subChecks: STANDARD_CONFIG_SUB_CHECKS,
    run: (values, positionals) => {
      if (positionals.length > 1) {
        throw new UsageError("check-standard-config takes at most one sub-check");
      }
      return checkStandardConfig({
        root: resolveRoot(values.root),
        subCheck: positionals[0] ?? null,
      });
    },
  },
  {
    name: "check-allowlists",
    kind: "check",
    summary: "Validate the allowlist files; expired entries and entries without a reason fail.",
    options: { root: { type: "string" }, json: { type: "boolean" }, today: { type: "string" } },
    help: [ROOT_HELP, JSON_HELP, TODAY_HELP],
    run: (values) => {
      if (values.today !== undefined && !isCalendarDate(values.today)) {
        throw new UsageError(
          `--today must be a date in the form YYYY-MM-DD, got "${values.today}"`,
        );
      }
      return checkAllowlists({ root: resolveRoot(values.root), today: values.today });
    },
  },
  {
    name: "check-next-floor",
    kind: "check",
    summary:
      "Fail when a lockfile resolves next below the lowest patched release of its major line.",
    options: { root: { type: "string" }, json: { type: "boolean" } },
    help: [ROOT_HELP, JSON_HELP],
    run: (values) => checkNextFloor({ root: resolveRoot(values.root) }),
  },
  {
    name: "check-phpstan-config",
    kind: "check",
    summary:
      "Read each Laravel app's effective PHPStan parameters: the level floor, the analysed paths, and the ignore settings.",
    options: { root: { type: "string" }, json: { type: "boolean" }, today: { type: "string" } },
    help: [ROOT_HELP, JSON_HELP, TODAY_HELP],
    positionals: "[sub-check]",
    subChecks: PHPSTAN_CONFIG_SUB_CHECKS,
    run: (values, positionals) => {
      if (positionals.length > 1) {
        throw new UsageError("check-phpstan-config takes at most one sub-check");
      }
      if (values.today !== undefined && !isCalendarDate(values.today)) {
        throw new UsageError(
          `--today must be a date in the form YYYY-MM-DD, got "${values.today}"`,
        );
      }
      return checkPhpstanConfig({
        root: resolveRoot(values.root),
        subCheck: positionals[0] ?? null,
        today: values.today,
      });
    },
  },
  {
    name: "check-baselines",
    kind: "check",
    summary:
      "Count each tool's error budget (baselines, ignore lists and inline ignores); with --base, fail when it grew.",
    options: {
      root: { type: "string" },
      json: { type: "boolean" },
      base: { type: "string" },
      head: { type: "string" },
    },
    help: [ROOT_HELP, JSON_HELP, BASE_HELP, HEAD_HELP],
    positionals: "[sub-check]",
    subChecks: BASELINE_SUB_CHECKS,
    run: (values, positionals) => {
      if (positionals.length > 1)
        throw new UsageError("check-baselines takes at most one sub-check");
      return checkBaselines({
        root: resolveRoot(values.root),
        subCheck: positionals[0] ?? null,
        base: values.base ?? null,
        head: values.head ?? null,
      });
    },
  },
  {
    name: "check-security-suites",
    kind: "check",
    summary: "Check that the test runners fail the run on the tests that prove nothing.",
    options: { root: { type: "string" }, json: { type: "boolean" } },
    help: [ROOT_HELP, JSON_HELP],
    positionals: "[sub-check]",
    subChecks: SECURITY_SUITES_SUB_CHECKS,
    run: (values, positionals) => {
      if (positionals.length > 1) {
        throw new UsageError("check-security-suites takes at most one sub-check");
      }
      return checkSecuritySuites({
        root: resolveRoot(values.root),
        subCheck: positionals[0] ?? null,
      });
    },
  },
  {
    name: "check-workflows",
    kind: "check",
    summary: "Check the GitHub Actions workflows against the CI contract.",
    options: { root: { type: "string" }, json: { type: "boolean" } },
    help: [ROOT_HELP, JSON_HELP],
    positionals: "[sub-check]",
    subChecks: WORKFLOWS_SUB_CHECKS,
    run: (values, positionals) => {
      if (positionals.length > 1) {
        throw new UsageError("check-workflows takes at most one sub-check");
      }
      return checkWorkflows({ root: resolveRoot(values.root), subCheck: positionals[0] ?? null });
    },
  },
  {
    name: "detect",
    kind: "info",
    summary:
      "Print the tracks found in the project files, and those the manifest declares, as JSON.",
    options: { root: { type: "string" } },
    help: [ROOT_HELP],
    run: (values) => JSON.stringify(detectReport({ root: resolveRoot(values.root) }), null, 2),
  },
  {
    name: "doctor",
    kind: "report",
    summary: "Check the environment and the project's adoption; exit 1 when an item fails.",
    options: { root: { type: "string" }, json: { type: "boolean" } },
    help: [ROOT_HELP, JSON_HELP],
    run: (values) => {
      const report = runDoctor({ root: resolveRoot(values.root) });
      return {
        ok: report.ok,
        text: formatDoctor(report),
        json: {
          tool: "cross-stack-standard",
          version: GENERATED.version,
          command: "doctor",
          ok: report.ok,
          checks: report.checks,
          summary: report.summary,
        },
      };
    },
  },
  {
    name: "list-checks",
    kind: "info",
    summary: "List the checks this tool runs.",
    options: { json: { type: "boolean" } },
    help: [JSON_HELP],
    run: (values) => listChecks(Boolean(values.json)),
  },
  {
    name: "help",
    kind: "info",
    summary: "Show help for the tool or for one command.",
    options: {},
    help: [],
    positionals: "[command]",
    run: (_values, positionals) => {
      if (positionals.length > 1) throw new UsageError("help takes at most one command name");
      if (positionals.length === 0) return usage();
      return usage(findCommand(positionals[0]));
    },
  },
]);

function findCommand(name) {
  const command = COMMANDS.find((entry) => entry.name === name);
  if (!command) throw new UsageError(`unknown command "${name}"; run "help" to list the commands`);
  return command;
}

/**
 * The `list-checks` output: one check per line, id first. A check with sub-checks is followed by
 * one line per sub-check, `<check>:<sub-check>`, the gate id and discriminator the rule registry
 * names; `node .cross-stack/bin/cross-stack.mjs <check> <sub-check>` runs it alone.
 */
function listChecks(asJson) {
  const checks = COMMANDS.filter((entry) => entry.kind === "check").map((entry) => ({
    id: entry.name,
    summary: entry.summary,
    ...(entry.subChecks ? { subChecks: Object.keys(entry.subChecks) } : {}),
  }));
  if (asJson) {
    const report = { tool: "cross-stack-standard", version: GENERATED.version, checks };
    return JSON.stringify(report, null, 2);
  }
  const rows = COMMANDS.filter((entry) => entry.kind === "check").flatMap((entry) => [
    [entry.name, entry.summary],
    ...Object.entries(entry.subChecks ?? {}).map(([sub, summary]) => [
      `${entry.name}:${sub}`,
      summary,
    ]),
  ]);
  const width = Math.max(...rows.map(([id]) => id.length)) + 2;
  return rows.map(([id, summary]) => `${id.padEnd(width)}${summary}`).join("\n");
}

/**
 * Resolves the project root: `--root` when given, else the project whose .cross-stack/bin/ holds
 * this file.
 *
 * @param {string|undefined} rootOption
 * @returns {string} Absolute path of an existing directory.
 */
export function resolveRoot(rootOption) {
  let root = rootOption;
  if (root === undefined) {
    const binDir = path.dirname(fileURLToPath(import.meta.url));
    const configDir = path.dirname(binDir);
    if (path.basename(binDir) !== "bin" || path.basename(configDir) !== ".cross-stack") {
      throw new UsageError(
        "cannot tell which project to check: this file is not inside <project>/.cross-stack/bin/; " +
          "pass --root <dir>",
      );
    }
    root = path.dirname(configDir);
  }
  const absolute = path.resolve(root);
  let stats;
  try {
    stats = fs.statSync(absolute);
  } catch {
    throw new UsageError(`--root ${root} does not exist`);
  }
  if (!stats.isDirectory()) throw new UsageError(`--root ${root} is not a directory`);
  return absolute;
}

function usage(command) {
  if (command) {
    const positionals = command.positionals ? ` ${command.positionals}` : "";
    const options = command.help.length > 0 ? " [options]" : "";
    const lines = [
      `Usage: ${INVOCATION} ${command.name}${positionals}${options}`,
      "",
      command.summary,
    ];
    if (command.help.length > 0) lines.push("", "Options:", ...command.help);
    const subChecks = Object.entries(command.subChecks ?? {});
    if (subChecks.length > 0) {
      const width = Math.max(...subChecks.map(([name]) => name.length)) + 2;
      lines.push(
        "",
        "Sub-checks (name one to run it alone):",
        ...subChecks.map(([name, summary]) => `  ${name.padEnd(width)}${summary}`),
      );
    }
    return lines.join("\n");
  }
  const width = Math.max(...COMMANDS.map((entry) => entry.name.length)) + 2;
  return [
    `cross-stack-standard ${GENERATED.version}: project tool of the Cross-Stack Standard`,
    "",
    `Usage: ${INVOCATION} <command> [options]`,
    "",
    "Commands:",
    ...COMMANDS.map((entry) => `  ${entry.name.padEnd(width)}${entry.summary}`),
    "",
    "Global options:",
    "  -h, --help      Show help.",
    "  --version       Print the version.",
    "",
    `Run "${INVOCATION} help <command>" for a command's options.`,
    "Exit codes: 0 clean, 1 check failed, 2 usage or internal error.",
  ].join("\n");
}

/**
 * Formats a finding as one line: `<ID> <path>:<line> <message>`.
 *
 * @param {Finding} finding
 * @returns {string}
 */
export function formatFinding(finding) {
  return `${finding.id} ${finding.path}:${finding.line} ${finding.message}`;
}

/**
 * Runs the tool.
 *
 * @param {string[]} argv Arguments after the script path.
 * @param {{ stdout?: (text: string) => void, stderr?: (text: string) => void }} [io]
 * @returns {number} The exit code.
 */
export function main(argv, io = {}) {
  const out = io.stdout ?? ((text) => process.stdout.write(text));
  const err = io.stderr ?? ((text) => process.stderr.write(text));
  try {
    return runCommand(argv, out, err);
  } catch (error) {
    if (error instanceof UsageError) {
      err(`cross-stack: ${error.message}\n`);
      return EXIT.USAGE;
    }
    err(`cross-stack: internal error: ${error instanceof Error ? error.stack : String(error)}\n`);
    return EXIT.USAGE;
  }
}

function runCommand(argv, out, err) {
  const [name, ...rest] = argv;
  if (name === undefined) {
    err(`${usage()}\n`);
    return EXIT.USAGE;
  }
  if (name === "--help" || name === "-h") {
    out(`${usage()}\n`);
    return EXIT.OK;
  }
  if (name === "--version") {
    out(`${GENERATED.version}\n`);
    return EXIT.OK;
  }
  const command = findCommand(name);

  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      options: { ...command.options, help: { type: "boolean", short: "h" } },
      allowPositionals: command.positionals !== undefined,
      strict: true,
    });
  } catch (error) {
    throw new UsageError(`${name}: ${error.message}`);
  }
  const { values, positionals } = parsed;
  if (values.help) {
    out(`${usage(command)}\n`);
    return EXIT.OK;
  }
  if (command.kind === "info") {
    out(`${command.run(values, positionals)}\n`);
    return EXIT.OK;
  }
  if (command.kind === "report") {
    const report = command.run(values, positionals);
    out(values.json ? `${JSON.stringify(report.json, null, 2)}\n` : `${report.text}\n`);
    return report.ok ? EXIT.OK : EXIT.FAIL;
  }

  const result = command.run(values, positionals);
  const ok = result.findings.length === 0;
  if (values.json) {
    const report = {
      tool: "cross-stack-standard",
      version: GENERATED.version,
      check: command.name,
      ok,
      findings: result.findings,
      summary: result.summary,
      ...(result.details ? { details: result.details } : {}),
    };
    out(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    out(result.findings.map((finding) => `${formatFinding(finding)}\n`).join(""));
    out(`${result.summary}\n`);
  }
  return ok ? EXIT.OK : EXIT.FAIL;
}

// <cross-stack-standard:generated>
// Written by scripts/build-plugin-data.mjs from VERSION and schemas/*.json. Do not edit by hand.
// prettier-ignore
const GENERATED = {
  "version": "0.2.0-dev.0",
  "standardSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://raw.githubusercontent.com/o6b7/cross-stack-standard/v0.2.0-dev.0/plugins/cross-stack-standard/data/standard.schema.json",
    "title": "Cross-Stack Standard project manifest",
    "description": "The manifest at .cross-stack/standard.json: which version of the Standard a project adopted, its tracks, profile, tier and modules, and the settings of the Standard's hooks.",
    "type": "object",
    "required": [
      "version",
      "tracks"
    ],
    "additionalProperties": false,
    "properties": {
      "$schema": {
        "type": "string",
        "description": "URL of this schema, for editor completion. Pin it to the adopted version."
      },
      "version": {
        "description": "The SemVer version of the Standard the project adopted; the upgrade skill reads it.",
        "type": "string",
        "pattern": "^(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)\\.(0|[1-9][0-9]*)(?:-(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\\+[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?$"
      },
      "tracks": {
        "description": "Stacks present in the project: laravel (JSON API), web (Next.js or React), mobile (Expo).",
        "type": "array",
        "minItems": 1,
        "maxItems": 3,
        "uniqueItems": true,
        "items": {
          "enum": [
            "laravel",
            "web",
            "mobile"
          ]
        }
      },
      "trackRoots": {
        "description": "The project-relative directory of each track whose files do not sit at the project root (a directory, or a list of them); a track without an entry uses the project root.",
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "laravel": {
            "$ref": "#/$defs/trackRoot"
          },
          "web": {
            "$ref": "#/$defs/trackRoot"
          },
          "mobile": {
            "$ref": "#/$defs/trackRoot"
          }
        }
      },
      "profile": {
        "description": "Web profile: next (App Router) or react-spa (Vite). Only valid with the web track; defaults to next.",
        "enum": [
          "next",
          "react-spa"
        ]
      },
      "tier": {
        "description": "Tier 1: the invariants only. Tier 2: the full Standard, for projects that are multi-tenant, have more than one developer, or are long-lived. When absent, Claude asks.",
        "enum": [
          1,
          2
        ]
      },
      "modules": {
        "description": "Optional modules. Each is true or false, or an object whose \"enabled\" defaults to true.",
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "tenancy": {
            "$ref": "#/$defs/moduleSetting"
          },
          "i18n": {
            "$ref": "#/$defs/moduleSetting"
          },
          "api-contract": {
            "$ref": "#/$defs/moduleSetting"
          },
          "bff-auth": {
            "$ref": "#/$defs/moduleSetting"
          },
          "design": {
            "$ref": "#/$defs/moduleSetting"
          },
          "browser-check": {
            "$ref": "#/$defs/moduleSetting"
          },
          "observability": {
            "$ref": "#/$defs/moduleSetting"
          }
        }
      },
      "locales": {
        "description": "BCP 47 language tags in canonical form, such as en or ar-SA. The first entry is the source locale.",
        "type": "array",
        "minItems": 1,
        "uniqueItems": true,
        "items": {
          "$ref": "#/$defs/locale"
        }
      },
      "companions": {
        "description": "The user's answer, per companion plugin, to adopt's install question: true approved and installed, false declined. A declined companion is never installed, and its tools are refused in this project.",
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "caveman": {
            "type": "boolean"
          },
          "impeccable": {
            "type": "boolean"
          },
          "figma": {
            "type": "boolean"
          },
          "playwright-mcp": {
            "type": "boolean"
          },
          "chrome-devtools-mcp": {
            "type": "boolean"
          }
        }
      },
      "disabled": {
        "description": "true turns every hook of the Standard off for this project.",
        "type": "boolean",
        "default": false
      },
      "hooks": {
        "description": "Settings for the Standard's Claude Code hooks. Environment variables override them.",
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "sessionStart": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "detect": {
                "description": "Detect the project's tracks at session start and add a short reminder.",
                "type": "boolean",
                "default": true
              }
            }
          },
          "postToolUse": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "phpstan": {
                "description": "Also run PHPStan on each edited PHP file. Off by default because it is slow.",
                "type": "boolean",
                "default": false
              },
              "budgetSeconds": {
                "description": "Time budget in seconds for formatting and linting one edited file.",
                "type": "integer",
                "minimum": 1,
                "maximum": 600
              }
            }
          },
          "stop": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "enabled": {
                "description": "Run the fast gate when Claude finishes a turn. CROSS_STACK_STANDARD_STOP_GATE=0 turns it off.",
                "type": "boolean",
                "default": true
              },
              "budgetSeconds": {
                "description": "Time budget in seconds for the fast gate.",
                "type": "integer",
                "minimum": 1,
                "maximum": 600,
                "default": 90
              },
              "command": {
                "description": "The name of the composer and/or npm script the fast gate runs: a script name, not a shell command.",
                "type": "string",
                "pattern": "^[A-Za-z0-9][A-Za-z0-9:._-]*$",
                "default": "check:fast"
              }
            }
          },
          "preToolUse": {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "protect": {
                "description": "Extra project-relative globs whose edits need confirmation, added to the built-in list.",
                "type": "array",
                "uniqueItems": true,
                "items": {
                  "$ref": "#/$defs/projectGlob"
                }
              },
              "protectCommands": {
                "description": "Extra JavaScript regular expressions for shell commands that need confirmation, added to the built-in list.",
                "type": "array",
                "uniqueItems": true,
                "items": {
                  "type": "string",
                  "minLength": 1
                }
              },
              "decision": {
                "description": "The answer to a protected tool call: ask (the user confirms) or deny (blocked, also in bypassPermissions mode; the user makes the change directly).",
                "enum": [
                  "ask",
                  "deny"
                ],
                "default": "ask"
              },
              "browserHosts": {
                "description": "Development hosts either browser companion (Playwright MCP or Chrome DevTools MCP) may open and work on without asking, added to the built-in local hosts (localhost, 127.0.0.1, [::1], 0.0.0.0, *.localhost, *.test). A leading *. matches any subdomain.",
                "type": "array",
                "uniqueItems": true,
                "items": {
                  "type": "string",
                  "pattern": "^(\\*\\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$"
                }
              },
              "agentModels": {
                "description": "The model set on an Agent call that names none, by subagent type (Explore, general-purpose, or a plugin agent such as cross-stack-standard:mechanic); it takes precedence over the subagent's own model. A call that names its own model keeps it, a fork always runs on the parent's model, and in auto mode the hook only asks Claude to name the model. The project's map replaces the default; {} turns the defaults off.",
                "type": "object",
                "additionalProperties": {
                  "enum": [
                    "haiku",
                    "sonnet",
                    "opus",
                    "fable"
                  ]
                },
                "default": {
                  "Explore": "haiku"
                }
              }
            }
          }
        }
      },
      "allowlistsDir": {
        "description": "A project-relative directory (no leading /, no .. segment, no glob characters) that holds the allowlist files, <RULE-ID>.json.",
        "type": "string",
        "pattern": "^(?![/\\\\])(?![A-Za-z]:)(?!(?:.*/)?\\.\\.(?:/|$))[^\\\\*?{}\\[\\]]+$",
        "default": ".cross-stack/allowlists"
      },
      "allowlistMaxDays": {
        "description": "The furthest ahead an allowlist entry's expiry date may lie, in days from today (UTC). A date further ahead is a finding, so an exception cannot be made permanent by a far-future date.",
        "type": "integer",
        "minimum": 1,
        "maximum": 3650,
        "default": 365
      },
      "rules": {
        "description": "Options of individual rules, keyed by rule ID. Each rule's options are added with the gate that reads them.",
        "type": "object",
        "additionalProperties": false,
        "properties": {
          "BE-004": {
            "description": "Options of the PHPStan configuration floor.",
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "minLevel": {
                "description": "The lowest PHPStan level the effective configuration may set: 8, the default, for a project that starts under the Standard, and 6 for an existing project that adopts it with a baseline. Raise it as the project's level rises; it never goes down. level max always meets it.",
                "type": "integer",
                "minimum": 6,
                "maximum": 10,
                "default": 8
              }
            }
          },
          "SEC-005": {
            "description": "Options of the API authentication rule, which the rate-limit and policy rules also read.",
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "publicRoutes": {
                "description": "The API routes that are public by design, such as login, each as an HTTP method and the route's URI as `php artisan route:list` shows it (\"POST api/v1/login\"; a route's GET also covers its HEAD, and a route with a domain is named with it, as in \"GET {account}.example.com/api/status\"). They need no authentication, and the rate-limit rule still requires them to be throttled. A route that should require authentication but does not yet belongs in the rule's dated allowlist instead.",
                "type": "array",
                "uniqueItems": true,
                "items": {
                  "type": "string",
                  "pattern": "^(?:GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|QUERY) \\S+$"
                },
                "default": []
              },
              "authMiddleware": {
                "description": "Middleware classes that authenticate a request, besides the framework's own (every class that implements Illuminate\\Contracts\\Auth\\Middleware\\AuthenticatesRequests, such as the one behind auth:sanctum). A route behind one of them, or a subclass, counts as authenticated.",
                "type": "array",
                "uniqueItems": true,
                "items": {
                  "type": "string",
                  "pattern": "^\\\\?[A-Za-z_][A-Za-z0-9_]*(?:\\\\[A-Za-z_][A-Za-z0-9_]*)*$"
                },
                "default": []
              }
            }
          },
          "SEC-014": {
            "description": "Options of the rule for models that guard only their key.",
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "serverOwnedFields": {
                "description": "The columns the server owns, each with the attribute of the authenticated user that supplies it, as in {\"user_id\": \"id\"}; a column and an attribute are each a letter or an underscore, then letters, digits and underscores. When a model guards only its key, every write route strips these fields from its input, and creating the model stamps each of them that its table has from the authenticated user.",
                "type": "object",
                "additionalProperties": {
                  "type": "string",
                  "pattern": "^[A-Za-z_][A-Za-z0-9_]*$"
                },
                "default": {}
              },
              "stripMiddleware": {
                "description": "The middleware class that strips the server-owned fields from a request's input, taking them as its parameters. A route behind it, or a subclass, counts as stripped.",
                "type": "string",
                "pattern": "^\\\\?[A-Za-z_][A-Za-z0-9_]*(?:\\\\[A-Za-z_][A-Za-z0-9_]*)*$",
                "default": "App\\Http\\Middleware\\StripServerOwnedFields"
              }
            }
          }
        }
      },
      "stack": {
        "description": "Settings of the one-library-per-concern check. Each key other than competingGroups names a concern (state, server-state, forms, validation, http, dates, styling, unit-tests, e2e-tests) that is being migrated from one library to another.",
        "type": "object",
        "properties": {
          "competingGroups": {
            "description": "Groups of libraries that compete for one concern, added to the curated catalogue the check ships with.",
            "type": "array",
            "items": {
              "type": "object",
              "required": [
                "concern",
                "packages"
              ],
              "additionalProperties": false,
              "properties": {
                "concern": {
                  "description": "Name of the concern, such as state or dates.",
                  "type": "string",
                  "minLength": 1
                },
                "packages": {
                  "description": "Package names (npm or Composer) that compete for the concern.",
                  "type": "array",
                  "minItems": 2,
                  "uniqueItems": true,
                  "items": {
                    "type": "string",
                    "minLength": 1
                  }
                }
              }
            }
          }
        },
        "additionalProperties": {
          "description": "A concern under migration.",
          "type": "object",
          "required": [
            "deprecated"
          ],
          "additionalProperties": false,
          "properties": {
            "deprecated": {
              "description": "Packages being migrated away from; they may stay installed next to the winner until the migration ends.",
              "type": "array",
              "minItems": 1,
              "uniqueItems": true,
              "items": {
                "type": "string",
                "minLength": 1
              }
            }
          }
        }
      }
    },
    "dependentSchemas": {
      "profile": {
        "description": "\"profile\" applies only when \"tracks\" includes \"web\".",
        "type": "object",
        "properties": {
          "tracks": {
            "type": "array",
            "contains": {
              "const": "web"
            }
          }
        }
      }
    },
    "allOf": [
      {
        "if": {
          "type": "object",
          "required": [
            "modules"
          ],
          "properties": {
            "modules": {
              "type": "object",
              "required": [
                "bff-auth"
              ],
              "properties": {
                "bff-auth": {
                  "$ref": "#/$defs/enabledModule"
                }
              }
            }
          }
        },
        "then": {
          "description": "The bff-auth module needs the web track with the next profile.",
          "type": "object",
          "properties": {
            "tracks": {
              "type": "array",
              "contains": {
                "const": "web"
              }
            },
            "profile": {
              "const": "next"
            }
          }
        }
      },
      {
        "if": {
          "type": "object",
          "required": [
            "modules"
          ],
          "properties": {
            "modules": {
              "type": "object",
              "required": [
                "i18n"
              ],
              "properties": {
                "i18n": {
                  "$ref": "#/$defs/enabledModule"
                }
              }
            }
          }
        },
        "then": {
          "description": "The i18n module needs a \"locales\" list; its first entry is the source locale.",
          "type": "object",
          "required": [
            "locales"
          ],
          "properties": {
            "locales": true
          }
        }
      }
    ],
    "$defs": {
      "moduleSetting": {
        "anyOf": [
          {
            "type": "boolean"
          },
          {
            "type": "object",
            "additionalProperties": false,
            "properties": {
              "enabled": {
                "type": "boolean",
                "default": true
              }
            }
          }
        ]
      },
      "enabledModule": {
        "description": "Matches a module setting that turns the module on.",
        "anyOf": [
          {
            "const": true
          },
          {
            "type": "object",
            "not": {
              "type": "object",
              "required": [
                "enabled"
              ],
              "properties": {
                "enabled": {
                  "const": false
                }
              }
            }
          }
        ]
      },
      "locale": {
        "description": "A BCP 47 language tag in canonical form, such as en, ar or zh-Hant-TW.",
        "type": "string",
        "pattern": "^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?(?:-(?:[0-9a-z]{5,8}|[0-9][0-9a-z]{3}))*$"
      },
      "projectGlob": {
        "description": "A project-relative glob with / separators, no leading / and no .. segment.",
        "type": "string",
        "minLength": 1,
        "pattern": "^(?![/\\\\])(?![A-Za-z]:)(?!\\./)(?!(?:.*/)?\\.\\.(?:/|$))[^\\\\]+$"
      },
      "trackRoot": {
        "description": "A project-relative directory (no leading /, no .. segment, no glob characters), or a non-empty list of them.",
        "anyOf": [
          {
            "$ref": "#/$defs/projectDir"
          },
          {
            "type": "array",
            "minItems": 1,
            "uniqueItems": true,
            "items": {
              "$ref": "#/$defs/projectDir"
            }
          }
        ]
      },
      "projectDir": {
        "description": "A project-relative directory: no leading /, no drive letter, no .. segment, no glob characters.",
        "type": "string",
        "minLength": 1,
        "pattern": "^(?![/\\\\])(?![A-Za-z]:)(?!(?:.*/)?\\.\\.(?:/|$))[^\\\\*?{}\\[\\]]+$"
      }
    }
  },
  "allowlistSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "$id": "https://raw.githubusercontent.com/o6b7/cross-stack-standard/v0.2.0-dev.0/plugins/cross-stack-standard/data/allowlist.schema.json",
    "title": "Cross-Stack Standard allowlist",
    "description": "A dated allowlist for one rule, stored as .cross-stack/allowlists/<RULE-ID>.json. Every entry needs a reason, an owner and an expiry date; expired entries fail the check.",
    "type": "object",
    "required": [
      "rule",
      "entries"
    ],
    "additionalProperties": false,
    "properties": {
      "$schema": {
        "type": "string",
        "description": "URL of this schema, for editor completion."
      },
      "rule": {
        "description": "The ID of the rule the entries apply to (a track prefix and three digits); it must match the file name.",
        "type": "string",
        "pattern": "^(?:BE|WEB|MOB|SEC|I18N|UI|PROC|CI)-[0-9]{3}$"
      },
      "entries": {
        "type": "array",
        "items": {
          "$ref": "#/$defs/entry"
        }
      }
    },
    "$defs": {
      "entry": {
        "type": "object",
        "required": [
          "match",
          "reason",
          "expires",
          "owner"
        ],
        "additionalProperties": false,
        "properties": {
          "match": {
            "description": "What the entry allows, in the form the rule's gate documents (for example a project-relative path or glob).",
            "type": "string",
            "minLength": 1
          },
          "reason": {
            "description": "Why the exception is needed.",
            "type": "string",
            "pattern": "\\S"
          },
          "expires": {
            "description": "The last day (UTC, YYYY-MM-DD) on which the entry is valid.",
            "type": "string",
            "format": "date",
            "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
          },
          "owner": {
            "description": "Who removes the entry: a GitHub handle, team or email address.",
            "type": "string",
            "pattern": "\\S"
          }
        }
      }
    }
  },
  "securityFloors": {
    "checked": "2026-11-12",
    "next": {
      "16": "16.4.5"
    }
  }
};
// </cross-stack-standard:generated>

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));

/** True when Node runs this file directly (not when it is imported, e.g. by tests). */
function isEntryPoint() {
  if (!process.argv[1]) return false;
  const real = (target) => {
    try {
      return fs.realpathSync(target);
    } catch {
      return path.resolve(target);
    }
  };
  return real(process.argv[1]) === real(fileURLToPath(import.meta.url));
}
