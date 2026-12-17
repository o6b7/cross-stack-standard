/**
 * PreToolUse on the Agent tool: the default model of a subagent call (ADR 0109). The real entry
 * point runs with the base Agent stdin fixture and the case's tool input. A call that names no
 * model, to a type listed in `hooks.preToolUse.agentModels`, comes back as `updatedInput` with
 * every field kept and `model` added, with context for Claude and no permission decision; every
 * other call is left alone with no output. The library functions are covered in-process.
 */

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { importPlugin, makeProject, projectFixture } from "./helpers/project.mjs";
import { fixtureVars, runHook, stdinFixture } from "./helpers/run-hook.mjs";

const {
  AGENT_TOOL,
  AUTO_MODE,
  DEFAULT_SUBAGENT_TYPE,
  MODEL_ALIASES,
  agentModelResult,
  defaultAgentModel,
} = await importPlugin("scripts/lib/agent-models.mjs");
const { defaultHookConfig, loadStandardSchema, resolveHookConfig } = await importPlugin(
  "scripts/lib/manifest.mjs",
);

/** A project with a manifest whose `hooks.preToolUse` is `preToolUse` (none when undefined). */
function projectWith(t, preToolUse) {
  const manifest = { version: "1.0.0", tracks: ["web"] };
  if (preToolUse !== undefined) manifest.hooks = { preToolUse };
  return makeProject(t, { ".cross-stack/standard.json": manifest });
}

/** Runs PreToolUse for an Agent call whose input is the base fixture's, changed by `input`. */
function runAgent(project, input = {}, options = {}) {
  const stdin = stdinFixture("pre-tool-use/agent", fixtureVars(project.root));
  const toolInput = { ...stdin.tool_input, ...input };
  for (const [key, value] of Object.entries(input)) if (value === undefined) delete toolInput[key];
  return {
    toolInput,
    result: runHook({
      event: "PreToolUse",
      stdin: { ...stdin, tool_input: toolInput },
      projectDir: project.root,
      ...options,
    }),
  };
}

function assertSilent(result, label = "") {
  assert.equal(result.exitCode, 0, `${label}: ${result.stdout}${result.stderr}`);
  assert.equal(result.stdout, "", `${label}: stdout`);
  assert.equal(result.stderr, "", `${label}: stderr`);
}

/** Asserts the call comes back on `model`, with every original field and no decision. */
function assertRouted(result, toolInput, { type, model }) {
  assert.equal(result.exitCode, 0, result.stderr);
  assert.equal(result.stderr, "");
  assert.equal(result.stdout, `${JSON.stringify(result.json)}\n`, "exactly one line of JSON");
  const output = result.json.hookSpecificOutput;
  assert.deepEqual(Object.keys(output).sort(), [
    "additionalContext",
    "hookEventName",
    "updatedInput",
  ]);
  assert.equal(output.hookEventName, "PreToolUse");
  assert.deepEqual(output.updatedInput, { ...toolInput, model });
  assert.equal(
    output.additionalContext,
    `Cross-Stack Standard: this ${type} subagent call now names model ${model}, the project's ` +
      "default for it (hooks.preToolUse.agentModels); an Agent call that names its own model " +
      "keeps it.",
  );
}

describe("PreToolUse on the Agent tool: the default model", { concurrency: true }, () => {
  test("an Explore call that names no model runs on haiku by default", async (t) => {
    const project = projectWith(t);
    const { toolInput, result } = runAgent(project, {
      subagent_type: "Explore",
      run_in_background: true,
    });
    assertRouted(await result, toolInput, { type: "Explore", model: "haiku" });
  });

  test("a project without a manifest is left alone, even with a detected stack", async (t) => {
    for (const files of [projectFixture("laravel-next-monorepo"), { "README.md": "# Notes\n" }]) {
      const project = makeProject(t, files);
      assertSilent(await runAgent(project, { subagent_type: "Explore" }).result);
    }
  });

  test("auto mode leaves the input unchanged and asks Claude to name the model", async (t) => {
    const project = projectWith(t);
    const stdin = stdinFixture("pre-tool-use/agent", fixtureVars(project.root));
    const result = await runHook({
      event: "PreToolUse",
      stdin: {
        ...stdin,
        permission_mode: "auto",
        tool_input: { ...stdin.tool_input, subagent_type: "Explore" },
      },
      projectDir: project.root,
    });
    assert.equal(result.exitCode, 0, result.stderr);
    assert.equal(result.stderr, "");
    assert.deepEqual(result.json, {
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        additionalContext:
          "Cross-Stack Standard: the project's default model for Explore subagents is haiku " +
          "(hooks.preToolUse.agentModels), but in auto mode the hook leaves Agent calls " +
          'unchanged, so this call runs without it; name model: "haiku" in Explore calls to use ' +
          "the default.",
      },
    });
    // Once Claude names the model, the hook is silent in auto mode too.
    const named = await runHook({
      event: "PreToolUse",
      stdin: {
        ...stdin,
        permission_mode: "auto",
        tool_input: { ...stdin.tool_input, subagent_type: "Explore", model: "haiku" },
      },
      projectDir: project.root,
    });
    assertSilent(named);
  });

  test("the other permission modes get the changed input", async (t) => {
    const project = projectWith(t);
    const stdin = stdinFixture("pre-tool-use/agent", fixtureVars(project.root));
    for (const mode of ["default", "plan", "acceptEdits", "dontAsk", "bypassPermissions"]) {
      const toolInput = { ...stdin.tool_input, subagent_type: "Explore" };
      const result = await runHook({
        event: "PreToolUse",
        stdin: { ...stdin, permission_mode: mode, tool_input: toolInput },
        projectDir: project.root,
      });
      assertRouted(result, toolInput, { type: "Explore", model: "haiku" });
    }
  });

  test("a call that names its own model keeps it", async (t) => {
    const project = projectWith(t);
    for (const model of MODEL_ALIASES) {
      const { result } = runAgent(project, { subagent_type: "Explore", model });
      assertSilent(await result, model);
    }
  });

  test("a fork is left alone: it always runs on the parent's model", async (t) => {
    const project = projectWith(t, { agentModels: { fork: "haiku" } });
    assertSilent(await runAgent(project, { subagent_type: "fork" }).result);
  });

  test("a type the map does not list is left alone", async (t) => {
    const project = projectWith(t);
    for (const type of ["general-purpose", "Plan", "cross-stack-standard:mechanic", "explore"]) {
      assertSilent(await runAgent(project, { subagent_type: type }).result, type);
    }
  });

  test("{} turns the defaults off", async (t) => {
    const project = projectWith(t, { agentModels: {} });
    assertSilent(await runAgent(project, { subagent_type: "Explore" }).result);
  });

  test("the project's map replaces the default instead of merging with it", async (t) => {
    const project = projectWith(t, { agentModels: { "general-purpose": "sonnet" } });
    const routed = runAgent(project, { subagent_type: "general-purpose" });
    assertRouted(await routed.result, routed.toolInput, {
      type: "general-purpose",
      model: "sonnet",
    });
    assertSilent(await runAgent(project, { subagent_type: "Explore" }).result, "Explore");
  });

  test("a call without a subagent type counts as general-purpose", async (t) => {
    const project = projectWith(t, { agentModels: { "general-purpose": "sonnet" } });
    const { toolInput, result } = runAgent(project, { subagent_type: undefined });
    assert.equal(Object.hasOwn(toolInput, "subagent_type"), false);
    assertRouted(await result, toolInput, { type: "general-purpose", model: "sonnet" });
  });

  test("a plugin agent can be listed by its namespaced type", async (t) => {
    const project = projectWith(t, { agentModels: { "cross-stack-standard:mechanic": "sonnet" } });
    const { toolInput, result } = runAgent(project, {
      subagent_type: "cross-stack-standard:mechanic",
    });
    assertRouted(await result, toolInput, {
      type: "cross-stack-standard:mechanic",
      model: "sonnet",
    });
  });

  test("an invalid map is ignored in favour of the default", async (t) => {
    const project = projectWith(t, {
      agentModels: { "general-purpose": "sonnet", Explore: "claude-haiku-5-5" },
    });
    assertSilent(await runAgent(project, { subagent_type: "general-purpose" }).result);
    const { toolInput, result } = runAgent(project, { subagent_type: "Explore" });
    assertRouted(await result, toolInput, { type: "Explore", model: "haiku" });
  });

  test("an opted-out project gets no output", async (t) => {
    const project = makeProject(t, {
      ".cross-stack/standard.json": { version: "1.0.0", tracks: ["web"] },
      "CLAUDE.md": "# Notes\n\ncross-stack-standard: declined\n",
    });
    assertSilent(await runAgent(project, { subagent_type: "Explore" }).result);
    const disabled = projectWith(t);
    assertSilent(
      await runAgent(
        disabled,
        { subagent_type: "Explore" },
        { env: { CROSS_STACK_STANDARD_DISABLE: "1" } },
      ).result,
    );
  });
});

describe("library: agent-models", () => {
  test("defaultAgentModel picks the listed alias, and nothing else", () => {
    const models = { Explore: "haiku", "general-purpose": "sonnet" };
    assert.deepEqual(defaultAgentModel(models, { subagent_type: "Explore" }), {
      type: "Explore",
      model: "haiku",
    });
    assert.deepEqual(defaultAgentModel(models, {}), {
      type: DEFAULT_SUBAGENT_TYPE,
      model: "sonnet",
    });
    assert.deepEqual(defaultAgentModel(models, { subagent_type: "" }), {
      type: DEFAULT_SUBAGENT_TYPE,
      model: "sonnet",
    });
    assert.equal(defaultAgentModel(models, { subagent_type: "Explore", model: "opus" }), null);
    assert.equal(defaultAgentModel(models, { subagent_type: "fork" }), null);
    assert.equal(defaultAgentModel(models, { subagent_type: "Plan" }), null);
    assert.equal(defaultAgentModel({ Explore: "gpt" }, { subagent_type: "Explore" }), null);
    for (const models of [undefined, null, [], "haiku"]) {
      assert.equal(defaultAgentModel(models, { subagent_type: "Explore" }), null);
    }
    // A key inherited from Object.prototype is not a listed type.
    assert.equal(defaultAgentModel({}, { subagent_type: "constructor" }), null);
  });

  test("an empty model counts as no model", () => {
    const models = { Explore: "haiku" };
    for (const model of [undefined, null, ""]) {
      assert.deepEqual(defaultAgentModel(models, { subagent_type: "Explore", model }), {
        type: "Explore",
        model: "haiku",
      });
    }
  });

  test("agentModelResult echoes the whole input and adds no decision", () => {
    const input = { description: "d", prompt: "p", subagent_type: "Explore", model: "" };
    const result = agentModelResult(input, { type: "Explore", model: "haiku" }, "default");
    assert.equal(result.exitCode, 0);
    const output = result.json.hookSpecificOutput;
    assert.deepEqual(output.updatedInput, { ...input, model: "haiku" });
    assert.equal(Object.hasOwn(output, "permissionDecision"), false);
    assert.equal(input.model, "", "the input object is not changed");

    const auto = agentModelResult(input, { type: "Explore", model: "haiku" }, AUTO_MODE);
    assert.deepEqual(Object.keys(auto.json.hookSpecificOutput).sort(), [
      "additionalContext",
      "hookEventName",
    ]);
  });

  test("the aliases are the Agent tool's, and the tool is Agent", () => {
    assert.equal(AGENT_TOOL, "Agent");
    assert.deepEqual([...MODEL_ALIASES], ["haiku", "sonnet", "opus", "fable"]);
  });

  test("the schema default is Explore on haiku, and a manifest map replaces it", async () => {
    const schema = loadStandardSchema();
    assert.deepEqual(defaultHookConfig(schema).preToolUse.agentModels, { Explore: "haiku" });
    const leaf = schema.properties.hooks.properties.preToolUse.properties.agentModels;
    assert.deepEqual(leaf.additionalProperties.enum, [...MODEL_ALIASES]);

    const replaced = await resolveHookConfig({
      manifest: { hooks: { preToolUse: { agentModels: { Plan: "opus" } } } },
      env: {},
    });
    assert.deepEqual(replaced.problems, []);
    assert.deepEqual(replaced.config.preToolUse.agentModels, { Plan: "opus" });

    const invalid = await resolveHookConfig({
      manifest: { hooks: { preToolUse: { agentModels: { Explore: "inherit" } } } },
      env: {},
    });
    assert.equal(invalid.problems.length, 1);
    assert.match(invalid.problems[0], /^hooks\.preToolUse\.agentModels /);
    assert.deepEqual(invalid.config.preToolUse.agentModels, { Explore: "haiku" });
  });
});
