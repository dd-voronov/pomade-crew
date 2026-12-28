// Whose sessions the crew works in: `sessions` in the workspace's `Apps/pomade-crew/settings.json`. `terminals` is agents
// in Pomade's terminals, `own` the engine's own sessions. A start that finds no value decides it once by what Crew has in
// the workspace, and writes it down (`sessionsAtStart`). The Owner writes the file by hand, or has Crew change this one
// key by the switch in the settings (`src/backend/switch/`).

import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Sessions } from "../../engine/api.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

export const APP_SETTINGS = "Apps/pomade-crew/settings.json";

/** The settings in a file of the workspace, none when it is missing; or why it cannot be used. */
export function readSettings(workspace: string, path: string): { raw: Record<string, unknown> } | { problem: string } {
  try {
    const raw: unknown = JSON.parse(whenThere(() => readFileSync(join(workspace, path), "utf8")) ?? "{}");
    return typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { raw: raw as Record<string, unknown> } : { problem: "it is not a JSON object" };
  } catch (error) {
    return { problem: `it cannot be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export const readAppSettings = (workspace: string): ReturnType<typeof readSettings> => readSettings(workspace, APP_SETTINGS);

/**
 * Whether Crew was never used in the workspace: its folder there is missing, or empty as Pomade may have made it. What
 * cannot be looked at, or is anything else, was used. Each start of Crew makes folders of its own in it.
 */
function isUnused(workspace: string): boolean {
  const folder = join(workspace, dirname(APP_SETTINGS));
  try {
    return readdirSync(folder).every((name) => name === ".DS_Store");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") return false;
  }
  try {
    // A link to a disk that is away leads nowhere now, and has the folder all the same.
    const isLink = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;
    return ![dirname(folder), folder].some(isLink);
  } catch {
    return false;
  }
}

/**
 * The way the crew works from this start on, asked for before Crew writes anything in the workspace. Without a value a
 * workspace in which Crew was never used gets `own` and any other `terminals`, and that is written down, so that no later
 * start judges by the files of this one. Whatever is in doubt is terminals: a file that cannot be read and a value that is
 * neither stay as they are, and `own` that cannot be written down is not begun.
 */
export function sessionsAtStart(workspace: string, say: (words: string) => void): Sessions {
  const inTerminals = (why: string): Sessions => {
    say(`${APP_SETTINGS}: ${why}; the crew works in terminals`);
    return "terminals";
  };
  const read = readAppSettings(workspace);
  if ("problem" in read) return inTerminals(read.problem);
  const { sessions } = read.raw;
  if (sessions === "terminals" || sessions === "own") return sessions;
  if (sessions !== undefined) return inTerminals(`"sessions" is ${JSON.stringify(sessions)}, not "terminals" or "own"`);
  if (!existsSync(workspace)) return inTerminals("the workspace is not there");
  const decided: Sessions = isUnused(workspace) ? "own" : "terminals";
  try {
    const refused = writeSessions(workspace, decided);
    if (refused) return inTerminals(refused.problem);
  } catch (error) {
    return inTerminals(`"sessions" cannot be written: ${error instanceof Error ? error.message : String(error)}`);
  }
  say(`${APP_SETTINGS}: it had no "sessions", and has "${decided}" now, as Crew was ${decided === "own" ? "never used" : "used before"} in this workspace`);
  return decided;
}

/**
 * Sets one key and leaves the rest of the file as the Owner wrote it. A reader sees the old file or the new one, never
 * a part. Why it was not written: a file that cannot be read is the Owner's to mend.
 */
export function writeSetting(workspace: string, path: string, key: string, value: string | boolean | number): { problem: string } | undefined {
  const file = join(workspace, path);
  const read = readSettings(workspace, path);
  if ("problem" in read) return read;
  const wanted = { ...read.raw, [key]: value };
  const text = whenThere(() => readFileSync(file, "utf8")) ?? "";
  // Their own spaces and lines stay, when the change of the one word gives just what is wanted.
  const written = JSON.stringify(value);
  const changed = key in read.raw ? text.replace(new RegExp(`("${key}"\\s*:\\s*)(?:"[^"\\\\]*"|true|false|-?[\\d.eE+-]+)`), (_, name: string) => `${name}${written}`) : text.replace(/\s*\}\s*$/, (end) => `,\n  "${key}": ${written}${end}`);
  const isIt = (each: string): boolean => {
    try {
      return JSON.stringify(JSON.parse(each)) === JSON.stringify(wanted);
    } catch {
      return false;
    }
  };
  mkdirSync(dirname(file), { recursive: true });
  writeWhole(file, isIt(changed) ? changed : `${JSON.stringify(wanted, null, 2)}\n`);
  return undefined;
}

export const writeAppSetting = (workspace: string, key: string, value: string | boolean | number): { problem: string } | undefined => writeSetting(workspace, APP_SETTINGS, key, value);

export const writeSessions = (workspace: string, sessions: Sessions): { problem: string } | undefined => writeAppSetting(workspace, "sessions", sessions);

const LAST_WAY = "sessions.json";

export type Runs = {
  /** The way the crew worked last, when that is not the present one: what it left is ended before `note`, after which there is none. */
  readonly left: Sessions | undefined;
  /** The name of a run of Pomade for what is held after a restart, from Pomade's own (`startId`). */
  nameOf: (startId: string) => string;
  /** Records the present way, at every start and as the last step of a change: a stop before it has the next start do them all again. */
  note: () => void;
};

/**
 * The crew's way of working is kept in the app's machine-local state with a mark made at each change of it, and the
 * mark is a part of a run's name: what waited on the way that was off is held as after a restart, also when Pomade
 * itself went on.
 */
export function runsOf(state: string, sessions: Sessions, say: (words: string) => void): Runs {
  const file = join(state, LAST_WAY);
  const mark = (): string => randomBytes(4).toString("hex");
  let since = "";
  let left: Sessions | undefined;
  try {
    const text = whenThere(() => readFileSync(file, "utf8"));
    // With nothing recorded the crew has only ever been in Pomade's terminals.
    const last = text === undefined ? { sessions: "terminals", since } : (JSON.parse(text) as { sessions?: unknown; since?: unknown } | null);
    since = last?.sessions === sessions && typeof last.since === "string" ? last.since : mark();
    if (last?.sessions !== sessions) left = sessions === "own" ? "terminals" : "own";
  } catch (error) {
    say(`how the crew worked last cannot be read: ${String(error)}`);
    since = mark();
    left = sessions === "own" ? "terminals" : "own";
  }
  return {
    get left() {
      return left;
    },
    nameOf: (startId) => (since === "" ? startId : `${startId} ${since}`),
    note() {
      writeWhole(file, `${JSON.stringify({ sessions, since })}\n`);
      left = undefined;
    },
  };
}
