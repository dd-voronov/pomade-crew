// One engine for each top-level group, all in the backend's process. They start one after the other, so a start's
// memory and processor time are one group's. A group that is gone has its engine stopped; its data stays. Each engine reads
// its group's standing directions from Crew's files, and hears when they changed.

import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { EngineState } from "../../engine/api.ts";
import type { Engine, EngineTexts, StartEngine } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";
import { DIRECTIONS_FILE, listPathOf } from "../directionLists.ts";
import { watchFolder } from "../watchFolder.ts";
import { groupDirections, type GroupDirections } from "./directions.ts";

const ENGINES_FOLDER = "Apps/pomade-crew/engine";
const AGENT_FOLDER = "Agents/Crew-agent";

type Kept = { group: Group; directions: GroupDirections; engine?: Engine; failed?: string };

export type EnginesOptions = {
  workspace: string;
  version: string;
  /** Loads the engine's code, at the first group that needs it. */
  load: () => Promise<StartEngine>;
  /** What the agents of a group are given to read of Crew's own. */
  textsOf: (groupId: string) => EngineTexts;
  say: (words: string) => void;
};

export type Engines = {
  /** Starts and stops engines until they are those of `groups`. */
  follow: (groups: readonly Group[]) => Promise<void>;
  states: () => EngineState[];
  stop: () => Promise<void>;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function enginesOf({ workspace, version, load, textsOf, say }: EnginesOptions): Engines {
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
    try {
      await each.engine?.stop();
    } catch (error) {
      say(`${each.group.name}: the engine did not stop cleanly: ${reasonOf(error)}`);
    }
  };

  const start = async (each: Kept): Promise<void> => {
    const { id, name } = each.group;
    const since = Date.now();
    try {
      const startEngine = await (loaded ??= load());
      const engine = await startEngine({ dataDir: folderOf(id), claudeFolder: join(workspace, AGENT_FOLDER), version, texts: textsOf(id), directions: each.directions, say: (words) => say(`${name}: ${words}`) });
      each.engine = engine;
      say(`${name}: the engine started in ${Date.now() - since} ms`);
    } catch (error) {
      each.failed = reasonOf(error);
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
        const { group, engine, failed } = each;
        const named = { groupId: group.id, name: group.name };
        if (failed !== undefined) return [{ ...named, status: "failed", reason: failed }];
        return [engine ? { ...named, status: "running", ...engine.facts() } : { ...named, status: "starting" }];
      }),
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
