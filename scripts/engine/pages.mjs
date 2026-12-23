// npm run engine:pages -- [--electron <program>] [--keep]
// Proves on the built backend, run on Pomade's Electron as Node, that a crewmate uses web pages of Pomade's: it opens one,
// reads, clicks, puts a picture of it on a card, asks the Owner for help and goes on when the page is given back, also
// over a restart of Crew; and the page closes with its task. Pomade is the kit's fake host, whose pages are made up,
// and Anthropic's API a stand-in. All in a box (box.mjs), which lets no connection out. `npm run build` goes first.

import { cpSync, existsSync, mkdirSync, renameSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openBox } from "./box.mjs";
import { bundle } from "./bundle.mjs";
import { ENGINE, mainCheckout, readArgs, root } from "./tree.mjs";

const args = process.argv.filter((each) => each !== "--keep");
const { electron = join(mainCheckout(), "../Pomade/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron") } = readArgs(args);
const built = join(root, "dist");
for (const [path, how] of [[join(built, "engine/entry.mjs"), "run npm run build"], [electron, "name Pomade's Electron with --electron"]])
  if (!existsSync(path)) throw new Error(`no ${path}: ${how}`);

const here = (name) => fileURLToPath(new URL(`./${name}`, import.meta.url));
const box = openBox();
try {
  const app = join(box.dir, "app");
  cpSync(built, app, { recursive: true });
  // The Owner's messages reach an engine through Crew's screens, which this has not: a door beside the entry takes them.
  renameSync(join(app, "engine/entry.mjs"), join(app, "engine/builtEntry.mjs"));
  cpSync(here("holds/door.mjs"), join(app, "engine/entry.mjs"));
  mkdirSync(join(box.dir, "ud"));
  await bundle({ inside: here("pages/inside.ts") }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
  const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
  process.exitCode = await box.run(resolve(electron), [join(box.dir, "script/inside.mjs"), box.dir, client], { cwd: box.dir, env: { ELECTRON_RUN_AS_NODE: "1" } });
} finally {
  if (process.argv.includes("--keep")) console.log(`left: ${box.dir}`);
  else box.remove();
}
