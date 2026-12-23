// npm run engine:roundtrip -- [--electron <program>] [--keep]
// Proves the built engine: from a copy of `dist/engine/` with nothing beside it, on Pomade's Electron as Node, three
// groups start in one process, and a change goes from the Owner's words to a merge in a made-up project. Anthropic's
// API is a stand-in on this Mac, the sign-in is made up, everything is written in a box (box.mjs) that lets no
// connection out, and the run fails when one was tried. `npm run build` goes first. --keep leaves the box to look at.

import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openBox } from "./box.mjs";
import { bundle } from "./bundle.mjs";
import { ENGINE, mainCheckout, readArgs, root } from "./tree.mjs";

const args = process.argv.filter((each) => each !== "--keep");
const { electron = join(mainCheckout(), "../Pomade/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron") } = readArgs(args);
const built = join(root, "dist/engine");
for (const [path, how] of [[join(built, "entry.mjs"), "run npm run build"], [electron, "name Pomade's Electron with --electron"]])
  if (!existsSync(path)) throw new Error(`no ${path}: ${how}`);

const box = openBox();
try {
  const copy = join(box.dir, "installed/engine");
  mkdirSync(join(copy, ".."), { recursive: true });
  cpSync(built, copy, { recursive: true });
  // The script stands on helpers of the engine's own tests, so it is bundled as they are.
  await bundle({ inside: fileURLToPath(new URL("./roundtrip/inside.ts", import.meta.url)) }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
  const watch = fileURLToPath(new URL("./roundtrip/watchNetwork.cjs", import.meta.url));
  const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
  process.exitCode = await box.run(resolve(electron), ["--require", watch, join(box.dir, "script/inside.mjs"), copy, client], {
    cwd: box.dir,
    env: { ELECTRON_RUN_AS_NODE: "1", CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs"), CREW_TRIP_NETWORK: join(box.dir, "network.jsonl"), NODE_OPTIONS: `--require ${watch}` },
  });
} finally {
  if (process.argv.includes("--keep")) console.log(`left: ${box.dir}`);
  else box.remove();
}
