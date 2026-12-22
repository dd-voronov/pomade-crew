// The state file of the stand-in GitHub, which a test and every running `gh` write.

import { mkdirSync, readFileSync, renameSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const LOCK_TRIES = 1_000;

const fileIn = (folder: string): string => join(folder, "state.json");

export const readState = (folder: string): Record<string, unknown> => JSON.parse(readFileSync(fileIn(folder), "utf8")) as Record<string, unknown>;

/** Changes the fields given and leaves every other as it is on disk now, one writer at a time; no reader sees half a file. */
export function changeState(folder: string, change: Record<string, unknown>): void {
  const lock = join(folder, "state.lock");
  for (let tries = 1; ; tries++) {
    try {
      mkdirSync(lock);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST" || tries === LOCK_TRIES) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
  try {
    const next = join(folder, "state.next.json");
    writeFileSync(next, JSON.stringify({ ...readState(folder), ...change }, null, 2));
    renameSync(next, fileIn(folder));
  } finally {
    rmdirSync(lock);
  }
}
