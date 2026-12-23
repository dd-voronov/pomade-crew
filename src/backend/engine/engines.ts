// One engine for each top-level group, all in the backend's process. They start one after the other, so a start's
// memory and processor time are one group's. A group that is gone has its engine stopped; its data stays. Each engine reads
// its group's standing directions from Crew's files, and hears when they changed.

import { mkdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { EngineState } from "../../engine/api.ts";
import type { Engine, EngineFolders, EngineLimit, EngineStart, EngineTexts, StartEngine } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";
import { DIRECTIONS_FILE, listPathOf } from "../directionLists.ts";
import { watchFolder } from "../watchFolder.ts";
import { AGENT_FOLDER } from "./agentFolder.ts";
import { groupDirections, type GroupDirections } from "./directions.ts";
import { engineLanding } from "./landing.ts";
import { type GroupHold, groupHold } from "./restartHolds.ts";

const ENGINES_FOLDER = "Apps/pomade-crew/engine";
/** In the engine's own folder, which goes with the group's work. */
const HOLD_FILE = "crew-restart.json";

type Kept = { group: Group; directions: GroupDirections; hold?: GroupHold; engine?: Engine; failed?: string };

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
  /** What all engines take from the crew's own agent. */
  agent?: Pick<EngineStart, "instructions" | "models">;
  /** The one account: hears what any group's session was told, and says what stands for an engine that starts. */
  account?: { heard: (limit: EngineLimit) => void; standing: () => EngineLimit[] };
  say: (words: string) => void;
};

export type Engines = {
  /** Starts and stops engines until they are those of `groups`. */
  follow: (groups: readonly Group[]) => Promise<void>;
  states: () => EngineState[];
  /** The Owner's Continue after a restart: one lane of a group, a group, or all. False when no such engine runs. */
  goOn: (groupId?: string, lane?: string) => boolean;
  /** Another login is in the crew's folder, or none. */
  loginReplaced: () => void;
  stop: () => Promise<void>;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function enginesOf({ workspace, version, load, textsOf, pomadeRun, folders, agent, account, say }: EnginesOptions): Engines {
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

  /** What one group's session was told holds for the others: they work on the same account. */
  const heard = (from: Kept, limit: EngineLimit): void => {
    account?.heard(limit);
    for (const each of kept.values()) if (each !== from) each.engine?.account?.hear(limit);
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
      const engine = await startEngine({ dataDir, claudeFolder: join(workspace, AGENT_FOLDER), version, texts: textsOf(id), directions: each.directions, restartHold: hold, landing, ...(folders ? { folders } : {}), ...agent, ...(account ? { account: { heard: (limit) => heard(each, limit) } } : {}), say: told });
      for (const limit of account?.standing() ?? []) engine.account?.hear(limit);
      each.engine = engine;
      each.hold = hold;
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
    loginReplaced() {
      for (const { group, engine } of kept.values()) engine?.account?.loginReplaced().catch((error: unknown) => say(`${group.name}: the new login was not taken: ${reasonOf(error)}`));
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
