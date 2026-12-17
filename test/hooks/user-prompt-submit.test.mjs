/**
 * UserPromptSubmit: the caveman plan-mode guard adds its reminder in plan mode only, and only
 * when a copy of caveman that can be active is installed; it never blocks the prompt and stays
 * silent where the Standard is opted out.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";

import {
  importPlugin,
  makeProject,
  PLUGIN_DIR,
  projectFixture,
  tempDir,
} from "./helpers/project.mjs";
import { fixtureVars, runHook, stdinFixture } from "./helpers/run-hook.mjs";

const { PLAN_MODE_REMINDER } = await importPlugin("scripts/handlers/user-prompt-submit.mjs");
const { loadCompanions } = await importPlugin("scripts/lib/companions.mjs");

const CAVEMAN = loadCompanions(PLUGIN_DIR).find((companion) => companion.name === "caveman");
const CAVEMAN_ID = `caveman@${CAVEMAN.marketplace}`;

/** A Claude Code configuration directory with these installs, settings and hand copies. */
function configDir(t, { plugins = {}, enabledPlugins = {}, skills = [] } = {}) {
  const dir = tempDir(t, "cross-stack-claude-config-");
  fs.mkdirSync(path.join(dir, "plugins"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "plugins", "installed_plugins.json"),
    JSON.stringify({ version: 2, plugins }),
  );
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify({ enabledPlugins }));
  for (const skill of skills) fs.mkdirSync(path.join(dir, "skills", skill), { recursive: true });
  return dir;
}

function cavemanAt(sha = CAVEMAN.sha) {
  return [{ scope: "user", version: CAVEMAN.version, gitCommitSha: sha }];
}

/** Caveman installed for the user from the Standard's marketplace at its pin. */
function withCaveman(t) {
  return { CLAUDE_CONFIG_DIR: configDir(t, { plugins: { [CAVEMAN_ID]: cavemanAt() } }) };
}

function run(project, mode, env = {}) {
  return runHook({
    event: "UserPromptSubmit",
    stdin: stdinFixture(`user-prompt-submit/${mode}`, fixtureVars(project.root)),
    projectDir: project.root,
    env,
  });
}

function reminderOf(result) {
  assert.equal(result.exitCode, 0);
  assert.equal(result.stderr, "");
  return result.json?.hookSpecificOutput?.additionalContext ?? null;
}

describe("UserPromptSubmit: caveman plan-mode guard", () => {
  test("plan mode adds the reminder as context for the turn", async (t) => {
    const project = makeProject(t, projectFixture("laravel-next-monorepo"));
    const result = await run(project, "plan", withCaveman(t));
    assert.equal(result.exitCode, 0);
    assert.equal(result.stderr, "");
    assert.deepEqual(result.json, {
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: PLAN_MODE_REMINDER,
      },
    });
    assert.match(PLAN_MODE_REMINDER, /caveman is suspended/);
    assert.match(PLAN_MODE_REMINDER, /resumes on the turns after plan mode ends/);
  });

  test("every other mode adds nothing", async (t) => {
    const project = makeProject(t, projectFixture("laravel-next-monorepo"));
    const result = await run(project, "default", withCaveman(t));
    assert.equal(result.exitCode, 0);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  });

  test("a project without a detected track still gets the guard", async (t) => {
    const project = makeProject(t);
    const result = await run(project, "plan", withCaveman(t));
    assert.equal(result.json?.hookSpecificOutput?.additionalContext, PLAN_MODE_REMINDER);
  });

  test("no reminder when no copy of caveman can be active", async (t) => {
    const project = makeProject(t);
    const cases = [
      ["nothing installed", {}],
      [
        "installed but disabled",
        { plugins: { [CAVEMAN_ID]: cavemanAt() }, enabledPlugins: { [CAVEMAN_ID]: false } },
      ],
      ["a skill that only shares part of the name", { skills: ["cave"] }],
    ];
    for (const [label, spec] of cases) {
      const result = await run(project, "plan", { CLAUDE_CONFIG_DIR: configDir(t, spec) });
      assert.equal(reminderOf(result), null, label);
      assert.equal(result.stdout, "", label);
    }
  });

  test("any active copy gets the reminder, whatever the consent or the commit", async (t) => {
    const declined = makeProject(t, {
      ".cross-stack/standard.json": {
        version: "1.0.0",
        tracks: ["web"],
        companions: { caveman: false },
      },
    });
    const cases = [
      ["the pin, consent declined", declined, { plugins: { [CAVEMAN_ID]: cavemanAt() } }],
      ["another commit", makeProject(t), { plugins: { [CAVEMAN_ID]: cavemanAt("0".repeat(40)) } }],
      ["another marketplace", makeProject(t), { plugins: { "caveman@elsewhere": cavemanAt() } }],
      ["a hand copy of a skill", makeProject(t), { skills: ["caveman-commit"] }],
    ];
    for (const [label, project, spec] of cases) {
      const result = await run(project, "plan", { CLAUDE_CONFIG_DIR: configDir(t, spec) });
      assert.equal(reminderOf(result), PLAN_MODE_REMINDER, label);
    }
  });

  test("silent in an opted-out project and with the environment switch", async (t) => {
    const declined = makeProject(t, { "CLAUDE.md": "cross-stack-standard: declined\n" });
    for (const result of [
      await run(declined, "plan", withCaveman(t)),
      await run(makeProject(t), "plan", { ...withCaveman(t), CROSS_STACK_STANDARD_DISABLE: "1" }),
    ]) {
      assert.equal(result.exitCode, 0);
      assert.equal(result.stdout, "");
      assert.equal(result.stderr, "");
    }
  });
});
