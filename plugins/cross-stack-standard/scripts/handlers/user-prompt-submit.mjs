/**
 * UserPromptSubmit: the caveman plan-mode guard. The caveman companion plugin gives terse,
 * clipped prose on demand; plan mode is a conversation in which the user reasons with Claude
 * and approves a plan, so there the answer must be complete prose. When the input's
 * `permission_mode` is `plan` and a copy of caveman that can be active is installed, this
 * handler adds one reminder to Claude's context for the turn; in every other mode it adds
 * nothing, so caveman keeps whatever level the user set.
 *
 * Outside plan mode it reads nothing but the hook input; in plan mode it also reads the companion
 * status (installed plugins, settings, hand copies). It starts no process and never blocks the
 * prompt.
 *
 * @module plugins/cross-stack-standard/scripts/handlers/user-prompt-submit
 */

import { loadStatus } from "../lib/companions.mjs";

/** The companion whose prose the reminder suspends. */
export const CAVEMAN = "caveman";

/** The reminder added to the turn while plan mode is active. */
export const PLAN_MODE_REMINDER =
  "Plan mode is active, so caveman is suspended for this turn whatever level was set: answer " +
  "in normal, complete prose, with full sentences, reasoning, trade-offs and questions written " +
  'out, the plan included. This is not "/caveman off": if caveman was on, it resumes on the ' +
  "turns after plan mode ends.";

/**
 * @param {import("../hook.mjs").HookContext} ctx
 * @returns {import("../lib/io.mjs").HookResult}
 */
export default function userPromptSubmit(ctx) {
  if (ctx.input.permission_mode !== "plan" || !cavemanInstalled(ctx)) return { exitCode: 0 };
  return {
    exitCode: 0,
    json: {
      hookSpecificOutput: {
        hookEventName: "UserPromptSubmit",
        additionalContext: PLAN_MODE_REMINDER,
      },
    },
  };
}

/**
 * Whether a copy of caveman that can be active is installed and enabled: from the pin, from
 * another commit, from another marketplace, or by hand. Consent does not decide it, because a
 * copy installed for the user answers /caveman in every project. A status that cannot be read
 * counts as installed: a needless reminder costs less than clipped prose in plan mode.
 *
 * @param {import("../hook.mjs").HookContext} ctx
 * @returns {boolean}
 */
export function cavemanInstalled(ctx) {
  try {
    const { statuses } = loadStatus({
      pluginRoot: ctx.pluginRoot,
      projectRoot: ctx.projectRoot,
      env: ctx.env,
      manifest: ctx.manifest?.manifest ?? null,
      dataDir: ctx.dataDir,
    });
    const status = statuses.find((entry) => entry.name === CAVEMAN);
    if (status === undefined) return false;
    return (status.install !== "missing" && status.enabled) || status.duplicates.length > 0;
  } catch (error) {
    ctx.log.debug(`caveman status unreadable: ${error?.message ?? error}`);
    return true;
  }
}
