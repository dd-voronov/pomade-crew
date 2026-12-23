// npm run test:unit [-- <files or folders>]
// The whole unit suite is a heavy run and takes its turn among the engine's (engine/guard.mjs). Named files run at
// once, in one process, but not while the machine is short of memory.

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { runGuarded, usedSwapMb } from "./engine/guard.mjs";

/** The swap in use over which nothing more starts beside a heavy run. */
const USED_SWAP_MB = 12288;

const root = fileURLToPath(new URL("..", import.meta.url));
const vitest = fileURLToPath(new URL("../node_modules/vitest/vitest.mjs", import.meta.url));
const args = process.argv.slice(2);
const options = { cwd: root, stdio: "inherit" };

if (args.some((arg) => !arg.startsWith("-"))) {
  const used = usedSwapMb();
  if (used > USED_SWAP_MB) throw new Error(`the machine has ${Math.round(used)} MB of swap in use, over ${USED_SWAP_MB}: try again later`);
  spawn(process.execPath, [vitest, "run", "--maxWorkers", "1", ...args], options).once("exit", (code) => (process.exitCode = code ?? 1));
} else process.exitCode = await runGuarded(process.execPath, [vitest, "run", "--maxWorkers", "3", ...args], options);
