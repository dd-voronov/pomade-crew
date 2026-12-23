// One engine for each top-level group, all in the backend's process. They start one after the other, so a start's
// memory and processor time are one group's. A group that is gone has its engine stopped; its data stays. Each engine reads
// its group's standing directions from Crew's files, and hears when they changed.

import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { EngineState } from "../../engine/api.ts";
import type { Engine, EngineAtWork, EngineFolders, EngineLooks, EngineTexts, LaneHeld, StartEngine } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";
import { DIRECTIONS_FILE, listPathOf } from "../directionLists.ts";
import { watchFolder } from "../watchFolder.ts";
import { groupDirections, type GroupDirections } from "./directions.ts";
import { engineLanding } from "./landing.ts";
import { type GroupPrograms, groupPrograms } from "./programs.ts";
import { type GroupHold, groupHold } from "./restartHolds.ts";

const ENGINES_FOLDER = "Apps/pomade-crew/engine";
const AGENT_FOLDER = "Agents/Crew-agent";
/** In the engine's own folder, which goes with the group's work. */
const HOLD_FILE = "crew-restart.json";
const PROGRAMS_FILE = "crew-programs.json";

/** The looks that keep a waiting crewmate's cache warm, about four hours: none once the account is this near a limit. */
const LOOKS: EngineLooks = { forCaptain: true, restAtUse: 0.9 };
/** An engine has this long to stop by itself, and its `claude` programs as long again to go. Pomade gives a backend ten seconds in all. */
const STOP_WITHIN_MS = 4000;
const GONE_WITHIN_MS = 2000;

type Kept = { group: Group; directions: GroupDirections; hold?: GroupHold; programs?: GroupPrograms; engine?: Engine; failed?: string };

export type EnginesOptions = {
  workspace: string;
  version: string;
  /** Loads the engine's code, at the first group that needs it. */
  load: () => Promise<StartEngine>;
  /** What the agents of a group are given to read of Crew's own. */
  textsOf: (groupId: string) => EngineTexts;
  /** Pomade's present run (its `startId`), known before the first group is. */
  pomadeRun: () => string;
  /** What an engine asks of a project's folder. */
  folders?: EngineFolders;
  /** Hears who works in a group, and `undefined` once its engine ended. */
  atWork?: (group: () => Group, now: EngineAtWork | undefined) => void;
  say: (words: string) => void;
};

export type Engines = {
  /** Starts and stops engines until they are those of `groups`. */
  follow: (groups: readonly Group[]) => Promise<void>;
  states: () => EngineState[];
  /** The Owner's Continue: one lane of a group, a group, or all. False when no such engine runs. */
  goOn: (groupId?: string, lane?: string) => boolean;
  /** Their Pause and Stop, the same way. False also when the group has no such lane. */
  halt: (as: LaneHeld, groupId?: string, lane?: string) => boolean;
  stop: () => Promise<void>;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function enginesOf({ workspace, version, load, textsOf, pomadeRun, folders, atWork, say }: EnginesOptions): Engines {
  const kept = new Map<string, Kept>();
  let order: readonly string[] = [];
  let stopped = false;
  let work: Promise<void> = Promise.resolve();
  let loaded: Promise<StartEngine> | undefined;

  const folderOf = (groupId: string): string => {
    const all = join(workspace, ENGINES_FOLDER);
    mkdirSync(all, { recursive: true });
    // Databases and working copies, which a workspace that is a git repository must not take in.
    writeFileSync(join(all, ".gitignore"), "*\n");
    return join(all, groupId);
  };

  const directionsChanged = (): void => {
    for (const { directions } of kept.values()) directions.changed();
  };
  let watching: { stop(): void } | undefined;
  /** Follows the lists of every group, each in a folder of its own below the common one, and Crew's record of them. */
  const watchLists = (): void => {
    watching ??= watchFolder(join(workspace, dirname(listPathOf(null))), {
      heard: (path) => path === null || basename(path) === DIRECTIONS_FILE || (path.startsWith("directions/") && path.endsWith(".jsonl")),
      read: directionsChanged,
    });
  };

  const end = async (each: Kept): Promise<void> => {
    each.directions.close();
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([each.engine?.stop(), new Promise((_, reject) => (late = setTimeout(() => reject(new Error(`not within ${STOP_WITHIN_MS} ms`)), STOP_WITHIN_MS)))]);
    } catch (error) {
      say(`${each.group.name}: the engine did not stop cleanly: ${reasonOf(error)}`);
    }
    clearTimeout(late);
    await each.programs?.end(GONE_WITHIN_MS);
    atWork?.(() => each.group, undefined);
  };

  const start = async (each: Kept): Promise<void> => {
    const { id, name } = each.group;
    const since = Date.now();
    try {
      const startEngine = await (loaded ??= load());
      const dataDir = folderOf(id);
      const told = (words: string): void => say(`${name}: ${words}`);
      const hold = groupHold({ file: join(dataDir, HOLD_FILE), pomadeRun: pomadeRun(), say: told });
      const landing = engineLanding({ state: join(dataDir, "landings"), say: told });
      const programs = (each.programs = groupPrograms({ file: join(dataDir, PROGRAMS_FILE), say: told }));
      await programs.endLeft();
      const engine = await startEngine({ dataDir, claudeFolder: join(workspace, AGENT_FOLDER), version, texts: textsOf(id), directions: each.directions, restartHold: hold, landing, ...(folders ? { folders } : {}), ...(atWork ? { atWork: (now) => atWork(() => each.group, now) } : {}), quietLooks: LOOKS, programs, say: told });
      each.engine = engine;
      each.hold = hold;
      say(`${name}: the engine started in ${Date.now() - since} ms`);
    } catch (error) {
      each.failed = reasonOf(error);
      await each.programs?.end(0);
      each.directions.close();
      say(`${name}: the engine did not start: ${each.failed}`);
    }
  };

  /** Brings what runs to what is wanted, a group at a time. */
  const settle = async (): Promise<void> => {
    for (const [id, each] of [...kept]) {
      if (order.includes(id) && !stopped) continue;
      kept.delete(id);
      await end(each);
    }
    for (const each of kept.values()) if (!stopped && !each.engine && each.failed === undefined) await start(each);
    // A stop that came while the last one started finds it here.
    if (stopped && kept.size > 0) await settle();
  };

  const next = (): Promise<void> => (work = work.then(settle));

  return {
    follow(groups) {
      if (stopped) return work;
      order = groups.map(({ id }) => id);
      if (groups.length > 0) watchLists();
      for (const group of groups) {
        const each = kept.get(group.id);
        if (each) {
          each.group = group;
          // A line may name a project that came or went.
          each.directions.changed();
          continue;
        }
        const made: Kept = { group, directions: groupDirections({ workspace, group: () => made.group, say: (words) => say(`${made.group.name}: ${words}`) }) };
        kept.set(group.id, made);
      }
      return next();
    },
    states: () =>
      order.flatMap((id): EngineState[] => {
        const each = kept.get(id);
        if (!each) return [];
        const { group, hold, engine, failed } = each;
        const named = { groupId: group.id, name: group.name };
        if (failed !== undefined) return [{ ...named, status: "failed", reason: failed }];
        return [engine ? { ...named, status: "running", waiting: hold?.waiting() ?? [], ...engine.facts() } : { ...named, status: "starting" }];
      }),
    goOn(groupId, lane) {
      const chosen = [...kept.values()].filter(({ group, engine }) => engine && (groupId === undefined || group.id === groupId));
      for (const { hold } of chosen) hold?.goOn(lane);
      return groupId === undefined || chosen.length > 0;
    },
    halt(as, groupId, lane) {
      const chosen = [...kept.values()].filter(({ group, engine }) => engine && (groupId === undefined || group.id === groupId));
      const done = chosen.map(({ hold }) => hold?.halt(as, lane) ?? false);
      return groupId === undefined || done.includes(true);
    },
    async stop() {
      stopped = true;
      watching?.stop();
      // Those that run end together: Pomade gives its apps few seconds.
      const running = [...kept.values()].filter(({ engine }) => engine);
      for (const { group } of running) kept.delete(group.id);
      await Promise.all(running.map(end));
      await next();
    },
  };
}
