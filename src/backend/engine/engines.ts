// One engine for each top-level group, all in the backend's process. They start one after the other, so a start's
// memory and processor time are one group's. A group that is gone has its engine stopped; its data stays.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { EngineState } from "../../engine/api.ts";
import type { Engine, StartEngine } from "../../engine/contract.ts";
import { type GroupHold, groupHold } from "./restartHolds.ts";

const ENGINES_FOLDER = "Apps/pomade-crew/engine";
const AGENT_FOLDER = "Agents/Crew-agent";
/** In the engine's own folder, which goes with the group's work. */
const HOLD_FILE = "crew-restart.json";

type NamedGroup = { id: string; name: string };
type Kept = { group: NamedGroup; hold?: GroupHold; engine?: Engine; failed?: string };

export type EnginesOptions = {
  workspace: string;
  version: string;
  /** Loads the engine's code, at the first group that needs it. */
  load: () => Promise<StartEngine>;
  /** Pomade's present run (its `startId`), known before the first group is. */
  pomadeRun: () => string;
  say: (words: string) => void;
};

export type Engines = {
  /** Starts and stops engines until they are those of `groups`. */
  follow: (groups: readonly NamedGroup[]) => Promise<void>;
  states: () => EngineState[];
  /** The Owner's Continue after a restart: one lane of a group, a group, or all. False when no such engine runs. */
  goOn: (groupId?: string, lane?: string) => boolean;
  stop: () => Promise<void>;
};

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function enginesOf({ workspace, version, load, pomadeRun, say }: EnginesOptions): Engines {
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

  const end = async (each: Kept): Promise<void> => {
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
      const dataDir = folderOf(id);
      const told = (words: string): void => say(`${name}: ${words}`);
      const hold = groupHold({ file: join(dataDir, HOLD_FILE), pomadeRun: pomadeRun(), say: told });
      const engine = await startEngine({ dataDir, claudeFolder: join(workspace, AGENT_FOLDER), version, restartHold: hold, say: told });
      each.engine = engine;
      each.hold = hold;
      say(`${name}: the engine started in ${Date.now() - since} ms`);
    } catch (error) {
      each.failed = reasonOf(error);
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
      for (const { id, name } of groups) {
        const each = kept.get(id);
        if (each) each.group = { id, name };
        else kept.set(id, { group: { id, name } });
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
    async stop() {
      stopped = true;
      // Those that run end together: Pomade gives its apps few seconds.
      const running = [...kept.values()].filter(({ engine }) => engine);
      for (const { group } of running) kept.delete(group.id);
      await Promise.all(running.map(end));
      await next();
    },
  };
}
