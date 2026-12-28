// The runbooks of a crew that works in its own sessions: one choice for all groups, kept beside the engines' data.
// What there is and whether it can be read is the engines' own knowledge, so any of them that runs is asked; a switch
// goes through one too, and the others hear of it.

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import type { EngineRunbooks } from "../../engine/contract.ts";
import { inOwnersWords } from "../../engine/leaderWords.ts";
import { type LockedRunbook, RUNBOOK_METHODS, type RunbookLists } from "../../engine/runbooks.ts";
import { type CatalogEntry, catalogEntry, RUNBOOK_CATALOG } from "../../process/runbooks/catalog.ts";
import { writeWhole } from "../taskFiles.ts";
import { runbookText } from "./runbookText.ts";

export const RUNBOOKS_FILE = "Apps/pomade-crew/runbooks.json";
/** Below the engines' folder, which no git repository takes in. */
const TEXTS = "Apps/pomade-crew/engine/.pomade/runbooks";

/** Ported, and off in the engine all the same: Crew's catalog has it on or off, and the engines leave it out. */
const LATER: Readonly<Record<string, { description: string; locked: string }>> = {
  batches: { description: "Merge your approved changes together as one batch pull request, so their checks run once.", locked: "Left for a later version." },
};

const lockedOf = (entry: CatalogEntry): LockedRunbook | undefined => {
  const { id, name, description } = entry;
  const later = LATER[id];
  if (later) return { id, name, ...later, hasText: true };
  return "locked" in entry ? { id, name, description, locked: entry.locked, hasText: entry.state === "waiting" } : undefined;
};
const LOCKED = RUNBOOK_CATALOG.flatMap((entry) => lockedOf(entry) ?? []);

export type CrewRunbooksOptions = {
  workspace: string;
  /** The folder of the Owner's own, from the workspace's. */
  ownFolder: string;
  /** The folder of the built-in ones. */
  builtIn: string;
  /** Asks an engine that runs; undefined when none does. */
  ask: (request: string, args: readonly unknown[]) => Promise<unknown> | undefined;
  /** Tells the screens. */
  changed: () => void;
  say: (words: string) => void;
};

export type CrewRunbooks = {
  /** For the start of one group's engine. */
  forEngine: () => EngineRunbooks;
  handlers: Record<string, (params: JsonValue) => Promise<JsonValue>>;
};

/** As the engine lists them. */
type Listed = { id: string; name: string; description: string; enabled: boolean; source?: string; path?: string; error?: string };

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export function crewRunbooks({ workspace, ownFolder, builtIn, ask, changed, say }: CrewRunbooksOptions): CrewRunbooks {
  const file = join(workspace, RUNBOOKS_FILE);
  const own = join(workspace, ownFolder);
  const listeners = new Set<() => void>();

  const read = (): Record<string, boolean> => {
    if (!existsSync(file)) return {};
    try {
      const saved: unknown = JSON.parse(readFileSync(file, "utf8"));
      if (!isObject(saved)) throw new Error("it is no list of switches");
      return Object.fromEntries(Object.entries(saved).filter((each): each is [string, boolean] => typeof each[1] === "boolean"));
    } catch (error) {
      say(`${RUNBOOKS_FILE} cannot be read, so each runbook stands as it starts: ${String(error)}`);
      return {};
    }
  };
  let kept: Record<string, boolean> | undefined;
  const states = (): Record<string, boolean> => ({ ...(kept ??= read()), ...Object.fromEntries(LOCKED.map(({ id }) => [id, false])) });
  const save = (next: Record<string, boolean>): void => {
    const locked = LOCKED.find(({ id }) => next[id]);
    if (locked) throw new Error(`${locked.name} is not in Crew yet: its switch stays off.`);
    const saved = Object.fromEntries(Object.entries(next).filter(([id]) => !LOCKED.some((each) => each.id === id)));
    mkdirSync(dirname(file), { recursive: true });
    writeWhole(file, `${JSON.stringify(saved, null, 2)}\n`);
    kept = saved;
  };

  const listsOf = (listed: readonly Listed[]): RunbookLists => ({
    builtIn: listed
      .filter(({ source, id }) => source === "builtin" && !LOCKED.some((each) => each.id === id))
      .map(({ id, name, description, enabled }) => ({ id, name: catalogEntry(id)?.name ?? name, description: inOwnersWords(catalogEntry(id)?.description ?? description), on: enabled })),
    notYet: LOCKED,
    own: listed.filter(({ source }) => source === "personal").map(({ id, name, description, enabled, error }) => ({ id, name, description, on: enabled, ...(error === undefined ? {} : { error }) })),
  });
  const listed = async (request = "inf:settings:runbooks:get", args: readonly unknown[] = []): Promise<Listed[] | undefined> => (await ask(request, args)) as Listed[] | undefined;
  const idOf = (params: JsonValue): string => {
    if (!isObject(params) || typeof params.id !== "string") throw new HostError("invalid-params", "Give the runbook's `id`.");
    return params.id;
  };
  const json = (value: unknown): JsonValue => value as JsonValue;

  return {
    forEngine() {
      let mine: (() => void) | undefined;
      return {
        folder: own,
        states,
        save(next) {
          save(next);
          for (const hear of listeners) if (hear !== mine) hear();
          changed();
        },
        onChange(hear) {
          if (mine) listeners.delete(mine);
          mine = hear;
          listeners.add(hear);
        },
      };
    },
    handlers: {
      [RUNBOOK_METHODS.list]: async () => {
        const now = await listed();
        return now ? json(listsOf(now)) : null;
      },
      [RUNBOOK_METHODS.set]: async (params) => {
        const id = idOf(params);
        const on = isObject(params) ? params.on : undefined;
        if (typeof on !== "boolean") throw new HostError("invalid-params", "Give `on`, true or false.");
        const now = await listed("inf:settings:runbooks:set", [id, on]);
        if (!now) throw new HostError("not-found", "No group's engine runs now.");
        return json(listsOf(now));
      },
      [RUNBOOK_METHODS.text]: async (params) => {
        const id = idOf(params);
        const isBuiltIn = LOCKED.some((each) => each.id === id && each.hasText) || (catalogEntry(id) !== undefined && !LOCKED.some((each) => each.id === id));
        const folder = isBuiltIn ? join(builtIn, id) : (await listed())?.find((each) => each.id === id && each.source === "personal")?.path;
        if (folder === undefined) throw new HostError("not-found", `There is no text of a runbook ${id}.`);
        const { name, text } = runbookText(folder, { isBuiltIn });
        // The name on the tab is the file's.
        const path = join(workspace, TEXTS, id.replace(/[^a-z0-9-]/g, "-"), `${name.replace(/[/\\:\0]/g, "-").replace(/^\.+/, "")}.md`);
        mkdirSync(dirname(path), { recursive: true });
        writeWhole(path, text);
        return { path: relative(workspace, path) };
      },
      [RUNBOOK_METHODS.folder]: () => {
        mkdirSync(own, { recursive: true });
        return Promise.resolve({ path: ownFolder });
      },
    },
  };
}
