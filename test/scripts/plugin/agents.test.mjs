/**
 * The plugin's subagents (`plugins/cross-stack-standard/agents/*.md`, ADR 0109): each file has
 * a front matter block with a name, a description and a model, uses only keys Claude Code reads
 * for plugin agents, and the mechanic agent runs on Haiku with no tool that delegates or browses.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import { REPO_ROOT } from "./helpers.mjs";

const AGENTS_DIR = path.join(REPO_ROOT, "plugins/cross-stack-standard/agents");

/** Front matter keys Claude Code reads for a plugin agent. */
const PLUGIN_AGENT_KEYS = new Set([
  "name",
  "description",
  "model",
  "effort",
  "maxTurns",
  "tools",
  "disallowedTools",
  "skills",
  "memory",
  "background",
  "omitClaudeMd",
  "isolation",
  "color",
]);

/** Keys Claude Code ignores for plugin agents, with a warning. */
const IGNORED_KEYS = ["permissionMode", "hooks", "mcpServers", "initialPrompt"];

/** The model aliases a plugin agent may name. */
const MODELS = new Set(["haiku", "sonnet", "opus", "fable", "inherit"]);

/**
 * The front matter of an agent file as `key → value` strings (the files use one-line values).
 *
 * @param {string} text
 * @returns {Record<string, string>}
 */
function frontMatter(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(match, "starts with a front matter block");
  const fields = {};
  for (const line of match[1].split("\n")) {
    const pair = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    assert.ok(pair, `one key: value per line: ${JSON.stringify(line)}`);
    assert.ok(!Object.hasOwn(fields, pair[1]), `${pair[1]} appears once`);
    fields[pair[1]] = pair[2].trim();
  }
  return fields;
}

const files = fs
  .readdirSync(AGENTS_DIR, { recursive: true })
  .filter((name) => String(name).endsWith(".md"))
  .map((name) => path.join(AGENTS_DIR, String(name)));

describe("plugin agents", () => {
  test("the directory holds the mechanic agent", () => {
    assert.deepEqual(
      files.map((file) => path.relative(AGENTS_DIR, file)),
      ["mechanic.md"],
    );
  });

  for (const file of files) {
    const label = path.relative(REPO_ROOT, file);
    const fields = frontMatter(fs.readFileSync(file, "utf8"));

    test(`${label}: names itself after the file and describes when to use it`, () => {
      assert.equal(fields.name, path.basename(file, ".md"));
      assert.doesNotMatch(fields.name, /:/);
      assert.ok(fields.description.length >= 80, "a description Claude can route on");
    });

    test(`${label}: sets a model and uses only keys plugin agents support`, () => {
      assert.ok(MODELS.has(fields.model), `model ${fields.model}`);
      for (const key of Object.keys(fields)) {
        assert.ok(PLUGIN_AGENT_KEYS.has(key), `${key} is not read for plugin agents`);
      }
      for (const key of IGNORED_KEYS) assert.equal(Object.hasOwn(fields, key), false, key);
    });
  }

  test("the mechanic runs on Haiku, bounded, and edits without whole-file writes, delegation or browsing", () => {
    const fields = frontMatter(fs.readFileSync(path.join(AGENTS_DIR, "mechanic.md"), "utf8"));
    assert.equal(fields.model, "haiku");
    assert.ok(Number(fields.maxTurns) > 0 && Number(fields.maxTurns) <= 60, "maxTurns bound");
    const tools = fields.tools.split(",").map((tool) => tool.trim());
    assert.deepEqual(tools, ["Read", "Grep", "Glob", "Edit", "Bash"]);
  });
});
