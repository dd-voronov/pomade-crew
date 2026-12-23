// Which crewmates are held and why (`src/tasks/held.ts`), in the app's machine-local state, `holds.json`: a session is
// this Mac's own. A hold ends when the crewmate is sent on, or when it works on all the same, as after the
// Owner's words in its terminal (`lastingWork.ts`). The file also names the run of Pomade that was seen last, which tells a restart of
// Pomade from one of Crew alone.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { HeldState } from "../tasks/held.ts";
import { lastingWork } from "./lastingWork.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

/**
 * A text typed at the very end of a turn starts one of its own right after. A turn that begins this soon after the
 * pause is that one, and no word of the Owner's.
 */
const OWN_TURN_MS = 5000;

/** `cut`: a turn of its was cut short when its session ended. */
export type Hold = { state: HeldState; since: number; cut?: true };

export type TabState = AgentTabInfo["state"] | "closed";

type Kept = { startId?: string; tasks: Record<string, Hold> };

export type CrewmateHolds = {
  of(folder: string): Hold | undefined;
  put(folder: string, state: HeldState, cut?: boolean): void;
  release(folder: string): void;
  /** What the crewmate's tab says: a pause comes about, or the crewmate goes on. The hold there is then. */
  seen(folder: string, tab: TabState): Hold | undefined;
  /** Whether this is another run of Pomade than the one seen before; false for the first ever. */
  isNewRun(startId: string): boolean;
  stop(): void;
};

export type CrewmateHoldsOptions = {
  state: string;
  /** A hold came, changed or went, and is kept. */
  changed: (folder: string, hold: Hold | undefined) => void;
  say: (words: string) => void;
  now?: () => number;
  /** How long a held crewmate works before it counts as going on. */
  workLastsMs?: number;
};

export function crewmateHolds({ state, changed, say, now = Date.now, workLastsMs }: CrewmateHoldsOptions): CrewmateHolds {
  const file = join(state, "holds.json");
  const read = (): Kept => {
    try {
      return JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? '{"tasks":{}}') as Kept;
    } catch (error) {
      say(`the holds kept of the crewmates cannot be read: ${String(error)}`);
      return { tasks: {} };
    }
  };
  const kept = read();
  const keep = (): void => writeWhole(file, `${JSON.stringify(kept)}\n`);

  const of = (folder: string): Hold | undefined => kept.tasks[folder];
  const put = (folder: string, held: HeldState, cut = false): void => {
    kept.tasks[folder] = { state: held, since: now(), ...(cut ? { cut } : {}) };
    keep();
    changed(folder, of(folder));
  };
  const release = (folder: string): void => {
    if (!of(folder)) return;
    delete kept.tasks[folder];
    keep();
    changed(folder, undefined);
  };

  const lasting = lastingWork(release, workLastsMs);

  return {
    of,
    put,
    release,
    seen(folder, tab) {
      const hold = of(folder);
      const isOwnTurn = hold?.state === "paused" && now() - hold.since < OWN_TURN_MS;
      lasting.seen(folder, tab === "working" && hold !== undefined && hold.state !== "pausing" && !isOwnTurn);
      if (!hold) return undefined;
      if (hold.state === "pausing") {
        if (tab !== "working" && tab !== "needs-you") put(folder, "paused", hold.cut);
      } else if (tab === "working" && isOwnTurn) {
        put(folder, "pausing", hold.cut);
      }
      return of(folder);
    },
    isNewRun(startId) {
      const { startId: before } = kept;
      if (before === startId) return false;
      kept.startId = startId;
      keep();
      return before !== undefined;
    },
    stop: lasting.stop,
  };
}
