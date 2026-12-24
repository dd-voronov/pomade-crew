// Keeps the engine's runs from filling the machine, which others work on at the same time: one run at a time over
// all worktrees, and an end to a run whose processes together, or the machine, pass a limit.

import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const MB = 1024 ** 2;
/** What all processes of one run may hold together. */
const RUN_LIMIT_MB = 6144;
/** What a light run may hold. */
const LIGHT_LIMIT_MB = 1024;
/** The swap in use over which a run neither starts nor goes on. Free swap tells nothing: macOS makes more as it needs it. */
const USED_SWAP_MB = 12288;
/** macOS's own word for memory that is about to run out (`kern.memorystatus_vm_pressure_level`). */
const CRITICAL = 4;
const LOOK_EVERY_MS = 1000;

const LOCK = join(tmpdir(), "crew-own-run.lock");
/** A file for each run of a few seconds that waits, named by its process: the others let it go first. */
const QUICK = join(tmpdir(), "crew-own-run.quick");
/** The same for every other run that waits, with the time it asked: the first to ask goes first. */
const WAITING = join(tmpdir(), "crew-own-run.waiting");
/** One line for each run, of every worktree: how long it waited, ran and what it held. */
const LOG = join(tmpdir(), "heavy-runs.jsonl");

function writeDown(run) {
  try {
    appendFileSync(LOG, `${JSON.stringify(run)}\n`);
  } catch (error) {
    console.error(`the run was not written down: ${error.message}`);
  }
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

function holder() {
  try {
    return Number(readFileSync(join(LOCK, "pid"), "utf8"));
  } catch {
    return undefined;
  }
}

/** When each of the runs named in `folder` asked, but for this one and those that are gone. */
function othersIn(folder) {
  try {
    return readdirSync(folder)
      .filter((pid) => Number(pid) !== process.pid && alive(Number(pid)))
      .map((pid) => Number(readFileSync(join(folder, pid), "utf8")));
  } catch {
    // No folder yet, or a run that got its turn while we looked: the next look tells.
    return [];
  }
}

/** How long the turn must have been free before a run that lets others go first takes it: longer than others take to see it. */
const LET_GO_FIRST_MS = 5000;
/** How long it lets others go first; then it takes its turn like any other run. */
const LET_GO_FIRST_FOR_MS = 15 * 60_000;

/**
 * Waits until no other run is under way, then holds the turn until `done`. With CREW_RUN_LETS_GO_FIRST set, as by the
 * suite for each of its parts, every run that waits goes before this one, for a quarter of an hour. A `quick` run goes
 * before all that are not; those go in the order they asked.
 */
async function takeTurn(quick) {
  const folder = quick ? QUICK : WAITING;
  const mark = join(folder, String(process.pid));
  const asked = Date.now();
  mkdirSync(folder, { recursive: true });
  // A run that lets others go first is in nobody's way.
  if (!process.env.CREW_RUN_LETS_GO_FIRST) writeFileSync(mark, String(asked));
  const forget = () => rmSync(mark, { force: true });
  process.on("exit", forget);
  try {
    return await waitForTurn(quick, asked);
  } finally {
    process.off("exit", forget);
    forget();
  }
}

async function waitForTurn(quick, asked) {
  const letsGoFirst = Boolean(process.env.CREW_RUN_LETS_GO_FIRST);
  let freeSince = asked;
  let told = false;
  let nameless = 0;
  for (;;) {
    if (letsGoFirst && Date.now() - asked < LET_GO_FIRST_FOR_MS) {
      if (existsSync(LOCK) && alive(holder() ?? process.pid)) freeSince = Infinity;
      else if (freeSince === Infinity) freeSince = Date.now();
      if (!(Date.now() - freeSince >= LET_GO_FIRST_MS)) {
        await sleep(LOOK_EVERY_MS / 2);
        continue;
      }
    }
    if (!quick && (othersIn(QUICK).length > 0 || othersIn(WAITING).some((others) => others < asked))) {
      await sleep(LOOK_EVERY_MS / 2);
      continue;
    }
    try {
      mkdirSync(LOCK);
      writeFileSync(join(LOCK, "pid"), String(process.pid));
      return { done: () => rmSync(LOCK, { recursive: true, force: true }) };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const pid = holder();
    // One that has just made the folder names itself at once; one that never does was killed in between.
    nameless = pid === undefined ? nameless + 1 : 0;
    if ((pid !== undefined && !alive(pid)) || nameless > 5) {
      rmSync(LOCK, { recursive: true, force: true });
      continue;
    }
    if (!told) console.error(`waiting for another engine run (process ${pid ?? "unknown"})`);
    told = true;
    await sleep(quick ? LOOK_EVERY_MS / 4 : LOOK_EVERY_MS);
  }
}

/** The swap in use, in MB, and macOS's level of memory pressure: 1 normal, 2 a warning, 4 critical. */
function machine() {
  const [swap, pressure] = execFileSync("/usr/sbin/sysctl", ["-n", "vm.swapusage", "kern.memorystatus_vm_pressure_level"], { encoding: "utf8" }).trim().split("\n");
  const used = /used = ([\d.]+)M/.exec(swap)?.[1];
  if (used === undefined) throw new Error(`the swap in use can't be read: ${swap}`);
  return { usedMb: Number(used), pressure: Number(pressure) };
}

export const usedSwapMb = () => machine().usedMb;

/** Every process below `root`, itself included, and those seen below it before that are still the same process. */
function family(root, seen) {
  const rows = execFileSync("/bin/ps", ["-axo", "pid=,ppid=,rss=,lstart="], { encoding: "utf8", maxBuffer: 16 * MB })
    .split("\n")
    .map((line) => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line))
    .filter(Boolean)
    .map(([, pid, parent, rss, started]) => ({ pid: Number(pid), parent: Number(parent), mb: Number(rss) / 1024, started }));
  const mine = new Map(rows.filter(({ pid, started }) => pid === root || seen.get(pid) === started).map((row) => [row.pid, row]));
  for (let grew = true; grew; ) {
    grew = false;
    for (const row of rows) {
      if (mine.has(row.pid) || !mine.has(row.parent)) continue;
      mine.set(row.pid, row);
      grew = true;
    }
  }
  for (const { pid, started } of mine.values()) seen.set(pid, started);
  return [...mine.values()];
}

/** Watches a run by its first process. Says at the end how much it held at most. */
function guard(root, { limitMb = RUN_LIMIT_MB, swapMb = USED_SWAP_MB } = {}) {
  const seen = new Map();
  let peak = 0;
  let most = 0;
  let swapped = 0;
  let ended = false;
  const end = () => {
    for (const { pid } of family(root, seen).reverse()) {
      try {
        process.kill(pid, "SIGKILL");
      } catch {
        // It is gone already.
      }
    }
  };
  const look = () => {
    const rows = family(root, seen);
    const held = rows.reduce((sum, { mb }) => sum + mb, 0);
    peak = Math.max(peak, held);
    most = Math.max(most, rows.length);
    const { usedMb, pressure } = machine();
    swapped = Math.max(swapped, usedMb);
    const why =
      held > limitMb ? `it holds ${Math.round(held)} MB, over ${limitMb}`
      : usedMb > swapMb ? `the machine has ${Math.round(usedMb)} MB of swap in use, over ${swapMb}`
      : pressure >= CRITICAL ? "macOS says that memory is about to run out"
      : undefined;
    if (why === undefined || ended) return;
    ended = true;
    console.error(`run ended: ${why}`);
    end();
  };
  const timer = setInterval(look, LOOK_EVERY_MS);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  const interrupted = () => {
    ended = true;
    end();
  };
  for (const signal of signals) process.on(signal, interrupted);
  look();
  return {
    ended: () => ended,
    held: () => ({ peakMb: Math.round(peak), swapMb: Math.round(swapped) }),
    stop: () => {
      clearInterval(timer);
      for (const signal of signals) process.off(signal, interrupted);
      // What the run left behind.
      end();
      console.error(`memory of the run: ${Math.round(peak)} MB at most, ${most} processes at most; swap in use ${Math.round(swapped)} MB at most`);
    },
  };
}

/** What runs, without the box around it (box.mjs) and the way to the program. */
function nameOf(program, args) {
  const [what, ...rest] = basename(program) === "sandbox-exec" ? args.slice(2) : [program, ...args];
  return [basename(what), ...rest].join(" ").slice(0, 120);
}

/**
 * Runs a heavy program when its turn comes, under the limits, and gives its exit code; 1 when it was ended. `quick` is
 * for one that takes a few seconds: it waits for the run under way and for no other. `light` is for a long one that holds
 * little: it takes no turn, and is ended over 1 GB.
 */
export async function runGuarded(program, args, options, { quick = false, light = false, ...limits } = {}) {
  const run = {
    asked: new Date().toISOString(),
    started: null,
    ended: null,
    session: "crew",
    cwd: String(options?.cwd ?? process.cwd()),
    command: nameOf(program, args),
    exit: null,
    peakMb: null,
    swapMb: null,
  };
  // Also for a process that is told to go while it waits; one that is killed outright leaves no line.
  let written = false;
  const finish = () => {
    if (written) return;
    written = true;
    writeDown({ ...run, ended: new Date().toISOString() });
  };
  const signals = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 };
  const gone = Object.entries(signals).map(([signal, code]) => [signal, () => process.exit(code)]);
  for (const [signal, go] of gone) process.on(signal, go);
  const stopWaiting = () => {
    for (const [signal, go] of gone) process.off(signal, go);
  };
  process.on("exit", finish);
  try {
    const turn = light ? { done: () => {} } : await takeTurn(quick);
    stopWaiting();
    try {
      run.started = new Date().toISOString();
      const child = spawn(program, args, options);
      const exit = new Promise((resolve, reject) => {
        child.once("error", reject);
        child.once("exit", (code) => resolve(code ?? 1));
      });
      if (child.pid === undefined) return await exit;
      const watch = guard(child.pid, light ? { limitMb: LIGHT_LIMIT_MB, ...limits } : limits);
      const code = await exit.finally(watch.stop);
      Object.assign(run, watch.held());
      run.exit = watch.ended() ? 1 : code;
      return run.exit;
    } finally {
      turn.done();
    }
  } finally {
    stopWaiting();
    process.off("exit", finish);
    finish();
  }
}
