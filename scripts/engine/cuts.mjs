// npm run engine:cuts -- [--every 3] [--electron <program>] [--keep]
// Kills the built engine for real in the middle of a landing and of a discard, after one run of git and another, starts it
// again, and sees that nothing is lost and nothing lands twice (cuts/inside.ts). The engine runs under Crew's own manager,
// in a process of its own (cuts/crew.ts). Then the push by the app, and the end of a working copy, are killed after every
// single run of git they make (cuts/steps.ts). `--every` says how many runs of git lie between two kills of the first part.
// Anthropic's API is a stand-in, the projects are made up, and all runs in a box (box.mjs). `npm run build` goes first.

import { existsSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openBox } from "./box.mjs";
import { bundle } from "./bundle.mjs";
import { ENGINE, mainCheckout, readArgs, root } from "./tree.mjs";

const args = process.argv.filter((each) => each !== "--keep");
const { electron = join(mainCheckout(), "../Pomade/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"), every = "3" } = readArgs(args);
const built = join(root, "dist/engine");
for (const [path, how] of [[join(built, "entry.mjs"), "run npm run build"], [electron, "name Pomade's Electron with --electron"]])
  if (!existsSync(path)) throw new Error(`no ${path}: ${how}`);

const here = (name) => fileURLToPath(new URL(`./cuts/${name}`, import.meta.url));
const box = openBox();
try {
  // The engine's packages that can't be bundled, for `step`, which runs its code as it is.
  symlinkSync(join(built, "node_modules"), join(box.dir, "node_modules"));
  await bundle({ inside: here("inside.ts"), crew: here("crew.ts"), steps: here("steps.ts"), step: here("step.ts") }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
  const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
  const env = { ELECTRON_RUN_AS_NODE: "1", CREW_TRIP_HOME: box.home, CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs") };
  process.exitCode = 0;
  for (const [script, ...given] of [["steps"], ["inside", built, client, every]]) {
    const code = await box.run(resolve(electron), [join(box.dir, `script/${script}.mjs`), ...given], { cwd: box.dir, env, light: script === "steps" });
    if (code !== 0) process.exitCode = code ?? 1;
  }
} finally {
  if (process.argv.includes("--keep")) console.log(`left: ${box.dir}`);
  else box.remove();
}
