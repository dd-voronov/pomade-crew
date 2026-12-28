// npm run engine:roundtrip -- [trip | folders | alone | linked | programs | lead | specialist | fresh | queued | passed-on | files | general | work --workspace <folder>] [--electron <program>] [--keep]
// Proves the built engine: from a copy of `dist/engine/` with nothing beside it, on Pomade's Electron as Node, under
// Crew's own manager. The scripts, each in a box (box.mjs) that lets no connection out; without a name all but the last three run:
//   trip    three groups start in one process, and in each a change goes from the Owner's words to a merge card, in one to a
//           merge; Pomade makes a new project (roundtrip/inside.ts)
//   folders the crew works in a project without git, reads one that is not opened, and is caught changing it
//           (roundtrip/folders.ts)
//   alone   two engines live through eight days of their own clocks with nobody there (roundtrip/alone.ts)
//   linked  a task of one group waits for a task of another, over a restart, and one crewmate works at a time over all
//           groups (roundtrip/linked.ts)
//   programs a crewmate's program: 9 parts wait for the Owner's yes, take their turns at the one place there is and go on
//           after a restart without doing any of it twice; and one of 8 parts, stopped at the limit of what it costs with
//           its starter (roundtrip/programs.ts)
//   lead    a team lead starts two crewmates at the one place there is, hears both over a restart, closes them and reports; another
//           has its work merged, repaired after the Owner's test, and ends after their press (roundtrip/lead.ts)
//   specialist  a specialist made up for the box is started by the Group Leader and by a team lead, asks before it sends
//           something out, and closes on the Owner's Accept (roundtrip/specialist.ts)
//   fresh   a Group Leader's conversation ends and is put away, and nothing of it reaches the next one (roundtrip/fresh.ts)
//   queued  messages wait while a Group Leader is at work; one is cancelled and never reaches it, over a restart too, and one
//           it has heard is not (roundtrip/queued.ts)
//   passed-on a request of the workspace's First Mate comes to a group that sends it back, and to the next, which starts a
//           crewmate for it; one waits for its leader's Continue over a restart, and none comes twice; one with work is
//           called back, one is sent elsewhere, and one brings a text and a picture (roundtrip/passed-on.ts)
//   files   one group's work to a merge, with the files of its task and cards and its sessions as the Agents app gets
//           them; runs only when named (roundtrip/files.ts)
//   general the crew without the Owner's general instructions and with them again, by all that Claude was sent, and
//           directions made from a text handed over; runs only when named (roundtrip/general.ts)
//   work    in a workspace that a development Pomade has open, a crewmate of each of three groups writes files for five
//           minutes, while somebody looks at what Pomade makes of them (roundtrip/work.ts)
// Anthropic's API is a stand-in on this Mac; the sign-in, the projects and the Mac's name are made up. Each script fails
// when a connection was tried or the Mac's name was sent to Claude. `npm run build` goes first. --keep leaves the boxes to look at.

import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { openBox } from "./box.mjs";
import { bundle } from "./bundle.mjs";
import { ENGINE, mainCheckout, readArgs, root } from "./tree.mjs";

const args = process.argv.filter((each) => each !== "--keep");
const { electron = join(mainCheckout(), "../Pomade/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"), workspace: given } = readArgs(args);
const workspace = given === undefined ? undefined : resolve(given);
const built = join(root, "dist/engine");
for (const [path, how] of [[join(built, "entry.mjs"), "run npm run build"], [electron, "name Pomade's Electron with --electron"]])
  if (!existsSync(path)) throw new Error(`no ${path}: ${how}`);

const SCRIPTS = { trip: { file: "inside", preload: [] }, folders: { file: "folders", preload: [] }, alone: { file: "alone", preload: ["jumpClock.cjs"] }, linked: { file: "linked", preload: [] }, programs: { file: "programs", preload: [] }, lead: { file: "lead", preload: [] }, specialist: { file: "specialist", preload: [] }, fresh: { file: "fresh", preload: [] }, queued: { file: "queued", preload: [] }, "passed-on": { file: "passed-on", preload: [] }, files: { file: "files", preload: [], onlyNamed: true }, general: { file: "general", preload: [], onlyNamed: true }, work: { file: "work", preload: [], onlyNamed: true } };
const named = args.slice(2).filter((each) => each in SCRIPTS);
if (named.includes("work") !== (workspace !== undefined)) throw new Error("`work` and --workspace go together");
// The script writes a made-up sign-in there and starts engines on made-up groups.
for (const path of workspace ? ["Agents/Crew-agent", "Apps/pomade-crew", "Projects/QuizLab", "Projects/Bakery", "Projects/Garden"] : [])
  if (existsSync(join(workspace, path))) throw new Error(`${path} is in that workspace already; give one made for this`);
const at = (name) => fileURLToPath(new URL(`./roundtrip/${name}`, import.meta.url));
/** In the engine's process and in every Node program it starts. */
const EVERYWHERE = ["watchNetwork.cjs", "nameOfTheMac.cjs"];

async function runInBox({ file, preload }) {
  const box = openBox({ writable: workspace ? [workspace] : [] });
  try {
    const copy = join(box.dir, "installed/engine");
    mkdirSync(join(copy, ".."), { recursive: true });
    cpSync(built, copy, { recursive: true });
    // The scripts stand on helpers of the engine's own tests, so they are bundled as they are.
    await bundle({ [file]: at(`${file}.ts`) }, join(box.dir, "script"), ["better-sqlite3", "koffi", "typescript", "@grpc/grpc-js"]);
    const client = join(ENGINE, `node_modules/@anthropic-ai/claude-agent-sdk-${process.platform}-${process.arch}/claude`);
    return await box.run(resolve(electron), [...[...EVERYWHERE, ...preload].flatMap((each) => ["--require", at(each)]), join(box.dir, `script/${file}.mjs`), copy, client], {
      cwd: box.dir,
      env: {
        ELECTRON_RUN_AS_NODE: "1",
        CREW_TRIP_HOME: box.home,
        // The stand-in for Claude Code serves no folder outside its home.
        ...(workspace ? { CREW_TRIP_WORKSPACE: workspace, HOME: workspace } : {}),
        CREW_TRIP_POMADE_GIT: process.env.CREW_E2E_POMADE_GIT ?? join(root, "e2e/support/pomade-git.mjs"),
        CREW_TRIP_NETWORK: join(box.dir, "network.jsonl"),
        NODE_OPTIONS: EVERYWHERE.map((each) => `--require ${at(each)}`).join(" "),
      },
    });
  } finally {
    if (process.argv.includes("--keep")) console.log(`left: ${box.dir}`);
    else box.remove();
  }
}

process.exitCode = 0;
for (const name of named.length > 0 ? named : Object.keys(SCRIPTS).filter((each) => !SCRIPTS[each].onlyNamed)) {
  console.log(`\n${name}`);
  const code = await runInBox(SCRIPTS[name]);
  if (code !== 0) process.exitCode = code ?? 1;
}
