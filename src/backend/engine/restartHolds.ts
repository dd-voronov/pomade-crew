// What waits for the Owner after a restart, for one group's engine. Pomade was closed: every crewmate and the first
// mate wait. Only Crew restarted, in the same run of Pomade: nothing new waits, and what already waited still does.
// Kept in a file, so that a restart of Crew before "Continue all" lets nobody go.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { RestartHold, WaitingLane } from "../../engine/contract.ts";

type Kept = { pomadeRun: string; waiting: string[] };

export type GroupHold = RestartHold & {
  /** The Owner's Continue: one lane, or without one all of the group's. */
  goOn: (lane?: string) => void;
  waiting: () => WaitingLane[];
};

function read(file: string): Kept | undefined {
  try {
    const { pomadeRun, waiting } = JSON.parse(readFileSync(file, "utf8")) as Partial<Kept>;
    if (typeof pomadeRun === "string" && Array.isArray(waiting)) return { pomadeRun, waiting: waiting.map(String) };
  } catch {
    // Not there, or not readable: which run it was is not known, so all wait.
  }
  return undefined;
}

export function groupHold({ file, pomadeRun, say }: { file: string; pomadeRun: string; say: (words: string) => void }): GroupHold {
  let waiting = new Set<string>();
  let engine: Parameters<RestartHold["attach"]>[0] | undefined;

  const save = (): void => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify({ pomadeRun, waiting: [...waiting] } satisfies Kept));
      renameSync(`${file}.new`, file);
    } catch (error) {
      say(`what waits after a restart was not saved: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const release = (lane: string): void => {
    if (waiting.delete(lane)) save();
  };

  return {
    begin(lanes) {
      const kept = read(file);
      waiting = new Set(kept?.pomadeRun === pomadeRun ? lanes.filter((lane) => kept.waiting.includes(lane)) : lanes);
      save();
    },
    holds: (lane) => waiting.has(lane),
    release,
    attach: (given) => void (engine = given),
    goOn(lane) {
      if (lane !== undefined) release(lane);
      else if (waiting.size > 0) {
        waiting.clear();
        save();
      }
      engine?.goOn(lane);
    },
    waiting: () => engine?.waiting() ?? [],
  };
}
