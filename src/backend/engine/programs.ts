// The `claude` programs of one group's engine, by process id, in a file: an engine that ends sees that each is gone, and
// one that starts ends those a killed backend left. A process id is used again by others, so a program counts as
// ours only while it began when we wrote it down.

import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { promisify } from "node:util";

import type { EnginePrograms } from "../../engine/contract.ts";

const run = promisify(execFile);
/** `ps` tells a start to the second, and ours is written just after it. */
const SAME_START_MS = 3000;
const LOOK_EVERY_MS = 50;

type Process = { pid: number; parent: number; began: number };

async function processes(): Promise<Process[]> {
  const { stdout } = await run("/bin/ps", ["-axo", "pid=,ppid=,lstart="], { env: { LC_ALL: "C" }, maxBuffer: 8 * 1024 * 1024 });
  return stdout.split("\n").flatMap((line): Process[] => {
    const [, pid, parent, began] = /^\s*(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(line) ?? [];
    return began === undefined ? [] : [{ pid: Number(pid), parent: Number(parent), began: Date.parse(began) }];
  });
}

/** Those of `roots` with every process below them, the lowest last. */
function trees(all: readonly Process[], roots: readonly number[]): number[] {
  const found = new Set(roots);
  // A set hands out what is added while it is walked.
  for (const pid of found) for (const each of all) if (each.parent === pid) found.add(each.pid);
  return [...found];
}

function kill(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Gone already.
  }
}

export type GroupPrograms = EnginePrograms & {
  /** The processes that work in a Claude session now. */
  pidsOf: (session: string) => number[];
  /** Ends what an earlier backend left; before the engine starts. */
  endLeft: () => Promise<void>;
  /** Waits at most `within` for those that run to exit, then ends them with all they started. */
  end: (within: number) => Promise<void>;
};

/** `changed` hears that one began or ended. */
export function groupPrograms({ file, changed, say }: { file: string; changed?: () => void; say: (words: string) => void }): GroupPrograms {
  const running = new Map<number, number>();
  const sessions = new Map<number, string>();

  const save = (): void => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify(Object.fromEntries(running)));
      renameSync(`${file}.new`, file);
    } catch (error) {
      say(`the programs it started were not written down: ${String(error)}`);
    }
  };
  const left = (): Map<number, number> => {
    try {
      return new Map(Object.entries(JSON.parse(readFileSync(file, "utf8")) as Record<string, number>).map(([pid, began]) => [Number(pid), began]));
    } catch {
      return new Map();
    }
  };
  /** Ends those of `programs` that are still the same process, and tells how many there were. */
  const endAll = async (programs: ReadonlyMap<number, number>): Promise<number> => {
    if (programs.size === 0) return 0;
    const all = await processes();
    const ours = all.filter(({ pid, began }) => Math.abs(began - (programs.get(pid) ?? -Infinity)) < SAME_START_MS).map(({ pid }) => pid);
    for (const pid of trees(all, ours)) kill(pid);
    return ours.length;
  };

  return {
    began(pid, session) {
      running.set(pid, Date.now());
      if (session !== undefined) sessions.set(pid, session);
      save();
      changed?.();
    },
    ended(pid) {
      sessions.delete(pid);
      if (!running.delete(pid)) return;
      save();
      changed?.();
    },
    pidsOf: (session) => [...sessions].flatMap(([pid, each]) => (each === session ? [pid] : [])),
    async endLeft() {
      try {
        const count = await endAll(left());
        if (count > 0) say(`ended ${count} claude left by a backend that was killed`);
      } catch (error) {
        say(`what a killed backend left was not looked for: ${String(error)}`);
      }
      save();
    },
    async end(within) {
      const until = Date.now() + within;
      while (running.size > 0 && Date.now() < until) await new Promise((resolve) => setTimeout(resolve, LOOK_EVERY_MS));
      const count = await endAll(running);
      if (count > 0) say(`ended ${count} claude that did not go by itself`);
    },
  };
}
