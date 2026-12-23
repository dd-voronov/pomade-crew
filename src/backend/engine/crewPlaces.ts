// The one limit of crewmates over all groups: `crewmates` in the workspace's `Apps/pomade-crew/settings.json`, four when
// it says nothing. It holds a start only: a crewmate that has started goes on, a review starts whatever it says, and so
// does what the Owner starts themself, and each of them counts. Read at every start, so a change holds from the next one.

import type { EngineAtWork, EngineCrewPlaces } from "../../engine/contract.ts";
import { APP_SETTINGS, readAppSettings } from "./sessions.ts";

const DEFAULT = 4;
/** A crewmate that was given a place is at work by then, or never will be. */
const TO_START_MS = 60_000;

/** Reads the setting. What it can't make sense of is the default, and is said once. */
export function crewmatesSetting(workspace: string, say: (words: string) => void): () => number {
  let said = "";
  return () => {
    const read = readAppSettings(workspace);
    const value = "raw" in read ? (read.raw["crewmates"] ?? DEFAULT) : undefined;
    const isNumber = typeof value === "number" && Number.isInteger(value) && value > 0;
    const problem = isNumber ? "" : `${APP_SETTINGS}: ${"problem" in read ? read.problem : `"crewmates" is ${JSON.stringify(value)}, not a whole number above 0`}; at most ${DEFAULT} crewmates work at a time`;
    if (problem !== said && problem !== "") say(problem);
    said = problem;
    return isNumber ? value : DEFAULT;
  };
}

export type CrewPlaces = {
  of: (groupId: string) => EngineCrewPlaces;
  /** Who works in a group now; `undefined` once its engine ended. */
  heard: (groupId: string, now: EngineAtWork | undefined) => void;
  /** Has the group's engine look again at what waits to start. */
  look: (groupId: string) => void;
};

export function crewPlaces(limit: () => number): CrewPlaces {
  /** The crewmates in mid-turn, by group. */
  const working = new Map<string, Set<string>>();
  /** Places given to starts that no engine told of yet, until when. */
  const given = new Map<string, { groupId: string; taskId: string; ends: NodeJS.Timeout }>();
  const hearing = new Map<string, () => void>();
  /** The groups that were refused, the longest waiting first. */
  const waiting = new Set<string>();

  const taken = (): number => [...working.values()].reduce((count, { size }) => count + size, 0) + given.size;
  const free = (): void => {
    if (waiting.size === 0 || taken() >= limit()) return;
    const groups = [...waiting];
    waiting.clear();
    for (const groupId of groups) hearing.get(groupId)?.();
  };
  const giveBack = (key: string): void => {
    clearTimeout(given.get(key)?.ends);
    given.delete(key);
  };

  return {
    of: (groupId) => ({
      take(taskId, byOwner) {
        const key = `${groupId}:${taskId}`;
        if (given.has(key) || working.get(groupId)?.has(taskId)) return undefined;
        const most = limit();
        if (!byOwner && taken() >= most) {
          waiting.add(groupId);
          return `It waits for a place: at most ${most} crewmate${most === 1 ? " works" : "s work"} at a time, over all groups.`;
        }
        const ends = setTimeout(() => {
          given.delete(key);
          free();
        }, TO_START_MS).unref();
        given.set(key, { groupId, taskId, ends });
        return undefined;
      },
      onFree: (hear) => void hearing.set(groupId, hear),
    }),
    heard(groupId, now) {
      if (now) working.set(groupId, new Set(now.turns.flatMap(({ lane }) => (lane === "firstmate" ? [] : [lane]))));
      else {
        working.delete(groupId);
        hearing.delete(groupId);
        waiting.delete(groupId);
      }
      for (const [key, place] of [...given]) if (place.groupId === groupId && (!now || working.get(groupId)?.has(place.taskId))) giveBack(key);
      free();
    },
    look: (groupId) => hearing.get(groupId)?.(),
  };
}
