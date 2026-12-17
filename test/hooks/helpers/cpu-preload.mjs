/**
 * Test-only preload (`node --import <this file> hook.mjs …`) that records the CPU time of a hook
 * run. When `HOOK_TEST_CPU_LOG` names a file, the run writes its user plus system CPU time, in
 * whole milliseconds, to that file as it exits. Unlike wall-clock time, CPU time hardly changes
 * when other processes compete for the cores, so a bound on it catches work added to every run
 * without failing on a busy machine.
 */

import fs from "node:fs";
import process from "node:process";

const log = process.env.HOOK_TEST_CPU_LOG;
if (log) {
  process.on("exit", () => {
    const { user, system } = process.cpuUsage();
    fs.writeFileSync(log, `${Math.round((user + system) / 1000)}\n`);
  });
}
