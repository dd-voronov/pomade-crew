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

/** `7,12-15` as the numbers it names. */
const numbersIn = (list) =>
  list.split(",").flatMap((part) => {
    const [, from, to = from] = /^(\d+)(?:-(\d+))?$/.exec(part) ?? [];
    if (from === undefined || Number(to) < Number(from)) throw new Error(`--step takes all, a number or a list like 7,12-15, not ${list}`);
    return Array.from({ length: Number(to) - Number(from) + 1 }, (_, at) => Number(from) + at);
  });

/** What differs between two ends of a day, line by line under its title. */
function differences(now, then) {
  const named = (text) => text.split("\n\n").flatMap((part) => part.trim().split("\n").slice(1).map((line) => `${part.trim().split("\n")[0]}: ${line.trim()}`));
  const [is, was] = [named(now), named(then)];
  return [...was.filter((line) => !is.includes(line)).map((line) => `- ${line}`), ...is.filter((line) => !was.includes(line)).map((line) => `+ ${line}`)].join("\n") || "the same lines, in another order or number";
}

/** Lives one day, killed after the step of this number; 0 is none. Gives how many steps a day has, or undefined when it did not end as it must. */
async function live(script, killedAfter) {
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
    cpSync(script, join(box.dir, "script"), { recursive: true });
    const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
    const preloads = ["./roundtrip/watchNetwork.cjs", "./roundtrip/jumpClock.cjs", "./day/sendToStandIn.cjs"].map(at).join(",");
    const code = await box.run(resolve(electron), [join(box.dir, "script/inside.mjs"), box.dir, client, preloads, String(killedAfter)], { cwd: box.dir, env: { ELECTRON_RUN_AS_NODE: "1", CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs"), CREW_TRIP_NETWORK: join(box.dir, "network.jsonl") } });
    if (code !== 0) return undefined;
    const end = readFileSync(join(box.dir, "end.txt"), "utf8");
    if (writes && killedAfter === 0) writeFileSync(END, end);
    const expected = existsSync(END) ? readFileSync(END, "utf8") : "";
    if (end !== expected) {
      console.log(`the day ended in other words:\n${differences(end, expected)}`);
      return undefined;
    }
    return Number(readFileSync(join(box.dir, "steps.txt"), "utf8"));
  } finally {
    if (keeps) console.log(`left: ${box.dir}`);
    else box.remove();
  }
}

const scripts = openBox();
const failed = [];
try {
  const script = join(scripts.dir, "script");
  await bundle({ inside: at("./day/inside.ts") }, script, ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
  const day = async (killedAfter) => {
    const steps = await live(script, killedAfter);
    if (steps === undefined) failed.push(killedAfter);
    console.log(`${killedAfter === 0 ? "an undisturbed day" : `killed after step ${killedAfter}`}: ${steps === undefined ? "FAILED" : "ok"}`);
    return steps ?? 0;
  };
  if (step === "all") {
    const steps = await day(0);
    for (let each = 1; each <= steps; each++) await day(each);
  } else for (const each of numbersIn(step)) await day(each);
} finally {
  scripts.remove();
}
console.log(failed.length === 0 ? "ok" : "FAILED");
process.exitCode = failed.length === 0 ? 0 : 1;
