// npm run engine:day -- [--step 7 | --step 7,12-15 | --step all] [--write] [--electron <program>] [--keep]
// A whole day of the crew on the built backend: two groups, five projects, and what goes wrong on a day (day/inside.ts).
// At its end the state of everything is written in words and compared with day/end.txt. With --step the day is lived again
// for each of these steps, and Crew is killed with all it started right after it, started again and goes on: the day must
// end in the same words. --write puts down the words of a day without a kill. Pomade is the kit's fake host, GitHub and
// Anthropic's API are stand-ins, and all is in a box (box.mjs) that lets no connection out. `npm run build` goes first.

import { cpSync, existsSync, mkdirSync, readFileSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openBox } from "./box.mjs";
import { bundle } from "./bundle.mjs";
import { ENGINE, mainCheckout, readArgs, root } from "./tree.mjs";

const flags = ["--keep", "--write"];
const { electron = join(mainCheckout(), "../Pomade/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"), step = "0" } = readArgs(process.argv.filter((each) => !flags.includes(each)));
const [keeps, writes] = flags.map((each) => process.argv.includes(each));
const built = join(root, "dist");
for (const [path, how] of [[join(built, "engine/entry.mjs"), "run npm run build"], [electron, "name Pomade's Electron with --electron"]])
  if (!existsSync(path)) throw new Error(`no ${path}: ${how}`);

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const END = at("./day/end.txt");

/** Lives one day, killed after the step of this number; 0 is none. */
async function live(killedAfter) {
  const box = openBox();
  try {
    const app = join(box.dir, "app");
    cpSync(built, app, { recursive: true });
    renameSync(join(app, "engine/entry.mjs"), join(app, "engine/builtEntry.mjs"));
    cpSync(at("./holds/door.mjs"), join(app, "engine/entry.mjs"));
    // The stand-in for GitHub reads it from the folder it is started in.
    const zip = "tests/fixtures/forge/measurement.zip";
    mkdirSync(join(box.dir, zip, ".."), { recursive: true });
    cpSync(join(ENGINE, zip), join(box.dir, zip));
    // The packages of the stand-ins that can't be bundled.
    symlinkSync(join(built, "engine/node_modules"), join(box.dir, "node_modules"));
    await bundle({ inside: at("./day/inside.ts") }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
    const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
    const preloads = ["./roundtrip/watchNetwork.cjs", "./roundtrip/jumpClock.cjs", "./day/sendToStandIn.cjs"].map(at).join(",");
    const code = await box.run(resolve(electron), [join(box.dir, "script/inside.mjs"), box.dir, client, preloads, String(killedAfter)], { cwd: box.dir, env: { ELECTRON_RUN_AS_NODE: "1", CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs"), CREW_TRIP_NETWORK: join(box.dir, "network.jsonl") } });
    if (code !== 0) return false;
    const end = readFileSync(join(box.dir, "end.txt"), "utf8");
    if (writes && killedAfter === 0) writeFileSync(END, end);
    const expected = existsSync(END) ? readFileSync(END, "utf8") : "";
    if (end === expected) return true;
    const [now, then] = [end.split("\n"), expected.split("\n")];
    console.log(`the day ended in other words:\n${[...then.filter((line) => !now.includes(line)).map((line) => `- ${line}`), ...now.filter((line) => !then.includes(line)).map((line) => `+ ${line}`)].join("\n") || "the same lines in another order"}`);
    return false;
  } finally {
    if (keeps) console.log(`left: ${box.dir}`);
    else box.remove();
  }
}

console.log(await live(step === "0" ? 0 : Number(step)) ? "ok" : "FAILED");
