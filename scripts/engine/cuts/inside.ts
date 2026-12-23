// The Owner presses Merge and Discard on finished work, and the process with Crew's engines is ended at one point of it and
// another, as a crash does. It starts again over the same workspace, and the work is looked at.

import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { cutter, type How } from "./cutter.ts";

const [built = "", client = "", every = "3"] = process.argv.slice(2);
const home = process.env.CREW_TRIP_HOME ?? "";
const project = join(home, "workspace/Projects/QuizLab");
const copies = join(home, "workspace/Apps/pomade-crew/engine/g-one/.pomade/worktrees/tasks");
const CREW = join(dirname(fileURLToPath(import.meta.url)), "crew.mjs");
const cut = cutter(join(home, "cut"));
const since = Date.now();
const say = (words: string): void => console.log(`${((Date.now() - since) / 1000).toFixed(1)} s  ${words}`);
const failures: string[] = [];
const expect = (what: string, held: boolean): void => {
  say(`${held ? "ok    " : "FAILED"}  ${what}`);
  if (!held) failures.push(what);
};

let crew: ChildProcess | undefined;
let asks = 0;
let log = "";
async function start(): Promise<void> {
  log = "";
  const child = spawn(process.execPath, [CREW, built, client], { detached: true, stdio: ["ignore", "pipe", "pipe", "ipc"], env: { ...process.env, PATH: `${cut.folder}:${process.env.PATH}` } });
  crew = child;
  for (const stream of [child.stdout, child.stderr]) stream?.on("data", (text: Buffer) => (log += text.toString()));
  await new Promise<void>((resolve, reject) => {
    child.once("message", () => resolve());
    child.once("exit", (code) => reject(new Error(`Crew's process ended with ${code} before it was ready:\n${log.slice(-3000)}`)));
  });
}
/** What the Owner does; undefined when the process ended before it answered. */
function ask<T>(what: string, given: object = {}): Promise<T | undefined> {
  const child = crew;
  if (!child || child.exitCode !== null || child.signalCode !== null) return Promise.resolve(undefined);
  const id = ++asks;
  return new Promise((resolve, reject) => {
    const hear = (message: { id?: number; answer?: T; error?: string }): void => {
      if (message.id !== id) return;
      done();
      if (message.error === undefined) resolve(message.answer);
      else reject(new Error(message.error));
    };
    const gone = (): void => {
      done();
      resolve(undefined);
    };
    const done = (): void => void (child.off("message", hear as never), child.off("exit", gone));
    child.on("message", hear as never);
    child.once("exit", gone);
    child.send({ id, what, given }, () => undefined);
  });
}
async function until(seconds: number, look: () => Promise<boolean> | boolean): Promise<boolean> {
  for (let left = seconds * 5; left > 0; left--) {
    if (await look()) return true;
    await wait(200);
  }
  return look();
}
const git = (...args: string[]): string => {
  try {
    return execFileSync("git", ["-C", project, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
};
const isDead = (): boolean => crew?.exitCode !== null || crew.signalCode !== null;
const nothingOpen = async (): Promise<boolean> => (await ask<{ open: number }>("state"))?.open === 0;

let changes = 0;
/** One change to its press, the kill, and what the next start makes of it. Gives whether it was killed. */
async function press(button: "merge" | "discard", after: number, how: How): Promise<boolean> {
  const file = `notes-${++changes}.md`;
  const [commits, pressed] = [Number(git("rev-list", "--count", "main")), button === "merge" ? "Merge" : "Discard"];
  await ask("want", { file, more: button === "discard" });
  let card: { task?: string } | null | undefined;
  if (!(await until(90, async () => ((card = await ask<{ task?: string } | null>("ready", { file, button })) ?? null) !== null))) {
    expect(`${file}: its merge card is up: ${JSON.stringify(await ask("state"))}\n${git("log", "--oneline", "-5")}\n${log.slice(-3000)}`, false);
    throw new Error("no card to press");
  }
  const task = card?.task ?? "";
  // The turn that wrote the card ends first.
  await wait(1000);
  cut.arm(after, how, crew?.pid ?? 0);
  await ask("press", { button });
  await until(30, async () => isDead() || (await nothingOpen()));
  // The copy goes after the task is closed.
  await until(10, () => isDead() || !existsSync(join(copies, task)));
  const killed = isDead();
  const step = cut.ran().at(after - 1) ?? "";
  cut.disarm();
  const when = killed ? `${pressed}, killed ${how} after run ${after} of git (${step.replace(/^-C \S+ /, "").slice(0, 90)})` : `${pressed}, not killed, ${cut.ran().length} runs of git`;
  if (killed) {
    await start();
    // What the press began is done by the start, or the card is there to press again.
    await until(20, async () => (await nothingOpen()) || (await ask("ready", { file, button })) !== null);
    if (!(await nothingOpen())) {
      say("   the card is up again: pressed once more");
      await ask("press", { button });
    }
  }
  const closed = await until(60, nothingOpen);
  const gone = await until(30, () => !existsSync(join(copies, task)) && git("for-each-ref", "--format=%(refname)", "refs/heads") === "refs/heads/main");
  const landed = Number(git("rev-list", "--count", "main")) - commits;
  const kept = `refs/infinitary/kept/${task}`;
  if (button === "merge") expect(`${when}: it is on main, once`, landed === 1 && git("show", `main:${file}`) !== "" && git("status", "--porcelain") === "");
  else expect(`${when}: main is as it was, and all of the work is kept`, landed === 0 && git("show", `${kept}:${file}`) !== "" && git("show", `${kept}:more-${file}`) === "untracked" && git("show", `${kept}:README.md`).endsWith("edited"));
  expect(`   the task is closed, its copy and its branch are gone${gone ? "" : `: ${existsSync(copies) ? readdirSync(copies).join() : ""} ${git("for-each-ref", "--format=%(refname)", "refs/heads")}`}`, closed && gone);
  if (!closed || !gone) say(log.slice(-3000));
  return killed;
}

try {
  await start();
  for (const button of ["merge", "discard"] as const)
    for (let after = 1, how: How = "all"; await press(button, after, how); after += Number(every)) how = how === "all" ? "alone" : "all";
  await ask("stop");
} catch (error) {
  failures.push(String(error));
  console.error(error);
} finally {
  if (crew?.pid !== undefined && !isDead()) process.kill(-crew.pid, "SIGKILL");
}
for (const each of failures) say(`FAILED: ${each}`);
process.exit(failures.length === 0 ? 0 : 1);
