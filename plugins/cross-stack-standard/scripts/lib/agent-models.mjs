/**
 * The default model of a subagent call (ADR 0109), for the PreToolUse matcher `Agent`. In a
 * project that has adopted the Standard (it has a manifest), a call that names no model, to a
 * subagent type listed in `hooks.preToolUse.agentModels`, gets the model listed there: the hook
 * answers with the call's whole input and `model` added as `updatedInput` (Claude Code replaces
 * the input with it), plus one line of context naming the model. It never answers a permission
 * decision, so the normal permission flow stays in charge.
 *
 * Auto mode is the exception. There the classifier has already reviewed the input Claude wrote,
 * and Claude Code can deny a call whose input a hook changed afterwards (only shell and file
 * tools are exempt). So in auto mode the input stays as it is, and the context line asks Claude
 * to name the model in its next calls instead; a call that names it is left alone.
 *
 * Left as it is: a call that names its own model (the caller's choice always wins), a fork (it
 * always runs on the parent's model), and a type the map does not list. A call without
 * `subagent_type` runs the general-purpose agent and is looked up under that name. The map's
 * model is set on the call, so it also takes precedence over a model in the subagent's own
 * definition.
 *
 * Nothing is protected here, so the default fails open: any problem leaves the call unchanged.
 *
 * @module plugins/cross-stack-standard/scripts/lib/agent-models
 */

/** The subagent tool's name in the hook input (matchers also accept its legacy name, Task). */
export const AGENT_TOOL = "Agent";

/** The model aliases the Agent tool accepts in its `model` argument. */
export const MODEL_ALIASES = Object.freeze(["haiku", "sonnet", "opus", "fable"]);

/** The subagent type of a call without `subagent_type`. */
export const DEFAULT_SUBAGENT_TYPE = "general-purpose";

/** The permission mode in which a hook must not change a call's input. */
export const AUTO_MODE = "auto";

/** The type of a fork, which ignores `model`. */
const FORK_TYPE = "fork";

/** The setting that holds the map, as the context line names it. */
const SETTING = "hooks.preToolUse.agentModels";

/**
 * The model a subagent call runs on by default, or null to leave the call as it is.
 *
 * @param {unknown} models The resolved `hooks.preToolUse.agentModels`.
 * @param {Record<string, any>} toolInput
 * @returns {{ type: string, model: string } | null}
 */
export function defaultAgentModel(models, toolInput) {
  if (models === null || typeof models !== "object" || Array.isArray(models)) return null;
  const named = toolInput.model;
  if (named !== undefined && named !== null && named !== "") return null;
  const type =
    typeof toolInput.subagent_type === "string" && toolInput.subagent_type !== ""
      ? toolInput.subagent_type
      : DEFAULT_SUBAGENT_TYPE;
  if (type === FORK_TYPE || !Object.hasOwn(models, type)) return null;
  const model = models[type];
  return MODEL_ALIASES.includes(model) ? { type, model } : null;
}

/**
 * The PreToolUse result for a call that gets a default model, with no permission decision:
 * every field of the input echoed back with `model` set, or, in auto mode, the input unchanged
 * and a request to name the model.
 *
 * @param {Record<string, any>} toolInput
 * @param {{ type: string, model: string }} choice
 * @param {unknown} [permissionMode] The hook input's `permission_mode`.
 * @returns {import("./io.mjs").HookResult}
 */
export function agentModelResult(toolInput, { type, model }, permissionMode) {
  const output = { hookEventName: "PreToolUse" };
  if (permissionMode === AUTO_MODE) {
    output.additionalContext =
      `Cross-Stack Standard: the project's default model for ${type} subagents is ${model} ` +
      `(${SETTING}), but in auto mode the hook leaves Agent calls unchanged, so this call runs ` +
      `without it; name model: "${model}" in ${type} calls to use the default.`;
  } else {
    output.updatedInput = { ...toolInput, model };
    output.additionalContext =
      `Cross-Stack Standard: this ${type} subagent call now names model ${model}, the ` +
      `project's default for it (${SETTING}); an Agent call that names its own model keeps it.`;
  }
  return { exitCode: 0, json: { hookSpecificOutput: output } };
}
