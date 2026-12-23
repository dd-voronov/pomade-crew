// npm run engine:roundtrip -- [trip | alone] [--electron <program>] [--keep]
// Proves the built engine: from a copy of `dist/engine/` with nothing beside it, on Pomade's Electron as Node, under
// Crew's own manager. Two scripts, each in a box (box.mjs) that lets no connection out; without a name both run:
//   trip    three groups start in one process, and in each a change goes from the Owner's words to a push, in one to a
//           merge; Pomade makes a new project (roundtrip/inside.ts)
//   alone   two engines live through eight days of their own clocks with nobody there (roundtrip/alone.ts)
// Anthropic's API is a stand-in on this Mac, the sign-in and the projects are made up, and each script fails when a
// connection was tried. `npm run build` goes first. --keep leaves the boxes to look at.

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

const SCRIPTS = { trip: { file: "inside", preload: [] }, alone: { file: "alone", preload: ["jumpClock.cjs"] } };
const named = args.slice(2).filter((each) => each in SCRIPTS);
const at = (name) => fileURLToPath(new URL(`./roundtrip/${name}`, import.meta.url));
const watch = at("watchNetwork.cjs");

async function runInBox({ file, preload }) {
  const box = openBox();
  try {
    const copy = join(box.dir, "installed/engine");
    mkdirSync(join(copy, ".."), { recursive: true });
    cpSync(built, copy, { recursive: true });
    // The scripts stand on helpers of the engine's own tests, so they are bundled as they are.
    await bundle({ [file]: at(`${file}.ts`) }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
    const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
    return await box.run(resolve(electron), [...["watchNetwork.cjs", ...preload].flatMap((each) => ["--require", at(each)]), join(box.dir, `script/${file}.mjs`), copy, client], {
      cwd: box.dir,
      env: { ELECTRON_RUN_AS_NODE: "1", CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs"), CREW_TRIP_NETWORK: join(box.dir, "network.jsonl"), NODE_OPTIONS: `--require ${watch}` },
    });
  } finally {
    if (process.argv.includes("--keep")) console.log(`left: ${box.dir}`);
    else box.remove();
  }
}

process.exitCode = 0;
for (const name of named.length > 0 ? named : Object.keys(SCRIPTS)) {
  console.log(`\n${name}`);
  const code = await runInBox(SCRIPTS[name]);
  if (code !== 0) process.exitCode = code ?? 1;
}
