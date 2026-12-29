// What waits for the Owner, for one group's engine: after a restart, or because they paused or stopped it. Pomade was
// closed: every crewmate and the Group Leader wait. Only Crew restarted, in the same run of Pomade: nothing new waits, and
// what already waited still does. Kept in a file, so that a restart of Crew before "Continue all" lets nobody go.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import type { LaneHeld, RestartHold, WaitingLane } from "../../engine/contract.ts";

/** The Group Leader's lane; this file holds its name. */
const GROUP_LEADER = "firstmate";

/** Why one waits. Neither: since a restart. */
type Wait = {
  as?: LaneHeld;
  /** The Owner chose this one by itself, so Continue for all leaves it. */
  alone?: true;
  /** One of a team lead's crew, which the Owner chose by itself: its lead's Continue leaves it. */
  own?: true;
};
type Kept = {
  pomadeRun: string;
  waiting: Record<string, Wait>;
  /** The whole group is held so, work its Group Leader still files too, until the Group Leader goes on. */
  group?: LaneHeld;
};

export type GroupHold = RestartHold & {
  /** The Owner's Continue: one lane, or without one the group's. */
  goOn: (lane?: string) => void;
  /** The Owner's Pause and Stop: one lane, or without one the group's. False when there is no such lane. */
  halt: (as: LaneHeld, lane?: string) => boolean;
  waiting: () => WaitingLane[];
  /** Every lane is held, whatever it is, or no longer is: Crew looks whether it may end. None of this is kept. */
  freeze: (isFrozen: boolean) => void;
};

const heldOf = (value: unknown): LaneHeld | undefined => (value === "paused" || value === "stopped" ? value : undefined);

function read(file: string): Kept | undefined {
  try {
    const { pomadeRun, waiting, group } = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    if (typeof pomadeRun !== "string" || typeof waiting !== "object" || waiting === null) return undefined;
    const waits = Object.entries(waiting as Record<string, Partial<Record<keyof Wait, unknown>> | null>).map(([lane, wait]): [string, Wait] => {
      const as = heldOf(wait?.as);
      return [lane, { ...(as ? { as } : {}), ...(wait?.alone === true ? { alone: true } : {}), ...(wait?.own === true ? { own: true } : {}) }];
    });
    const whole = heldOf(group);
    return { pomadeRun, waiting: Object.fromEntries(waits), ...(whole ? { group: whole } : {}) };
  } catch {
    // Not there, or not readable: which run it was is not known, so all wait.
    return undefined;
  }
}

export function groupHold({ file, pomadeRun, say }: { file: string; pomadeRun: string; say: (words: string) => void }): GroupHold {
  let waiting = new Map<string, Wait>();
  let group: LaneHeld | undefined;
  /** The lanes there were when the group was held; any other is work filed since. */
  let known = new Set<string>();
  let frozen = false;
  let engine: Parameters<RestartHold["attach"]>[0] | undefined;

  const save = (): void => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.new`, JSON.stringify({ pomadeRun, waiting: Object.fromEntries(waiting), ...(group ? { group } : {}) } satisfies Kept));
      renameSync(`${file}.new`, file);
    } catch (error) {
      say(`what waits for the Owner was not saved: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  /** What waits by a lane's name; work filed while the group is held begins to wait here. */
  const waitOf = (lane: string): Wait | undefined => {
    if (group && !known.has(lane)) {
      known.add(lane);
      waiting.set(lane, { as: group });
      save();
    }
    return waiting.get(lane);
  };
  const release = (lane: string): void => {
    const under = engine?.under(lane) ?? [];
    const stays = new Set(under.filter((each) => waitOf(each)?.own).flatMap((each) => [each, ...(engine?.under(each) ?? [])]));
    const held = [lane, ...under].filter((each) => waitOf(each) && !stays.has(each));
    if (held.length === 0) return;
    for (const each of held) waiting.delete(each);
    // A Group Leader at work again may start crewmates.
    if (lane === GROUP_LEADER) group = undefined;
    save();
  };

  return {
    begin(lanes) {
      const kept = read(file);
      const sameRun = kept?.pomadeRun === pomadeRun;
      waiting = new Map(lanes.filter((lane) => !sameRun || kept.waiting[lane]).map((lane) => [lane, kept?.waiting[lane] ?? {}]));
      group = kept?.group;
      known = new Set(lanes);
      save();
    },
    holds: (lane) => frozen || waitOf(lane) !== undefined,
    heldAs: (lane) => waitOf(lane)?.as,
    release,
    attach: (given) => void (engine = given),
    goOn(lane) {
      if (lane !== undefined) release(lane);
      else if (waiting.size > 0 || group) {
        waiting = new Map([...waiting].filter(([, { alone }]) => alone));
        group = undefined;
        save();
      }
      engine?.goOn(lane);
    },
    halt(as, lane) {
      const lanes = engine?.lanes() ?? [];
      if (lane !== undefined && !lanes.includes(lane)) return false;
      // Pause does not soften a Stop.
      const goes = (each: string): boolean => {
        const held = waitOf(each)?.as;
        return held !== as && held !== "stopped";
      };
      const chosen = lane === undefined ? lanes : [lane, ...(engine?.under(lane) ?? [])];
      const changed = chosen.filter(goes);
      for (const each of changed) waiting.set(each, { ...waiting.get(each), as, ...(lane !== undefined ? { alone: true } : {}) });
      if (lane === undefined) {
        group = group === "stopped" ? group : as;
        known = new Set(lanes);
      } else {
        for (const each of chosen) {
          const wait = waiting.get(each);
          if (wait) waiting.set(each, { ...wait, alone: true, ...(each === lane && engine?.ofCrew(lane) ? { own: true } : {}) });
        }
      }
      save();
      engine?.halt(changed, as);
      return true;
    },
    waiting: () => (engine?.waiting() ?? []).map((each) => (waiting.get(each.lane)?.own ? { ...each, own: true } : each)),
    freeze: (isFrozen) => void (frozen = isFrozen),
  };
}
