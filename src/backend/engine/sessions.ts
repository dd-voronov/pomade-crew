// Whose sessions the crew works in: `sessions` in the workspace's `Apps/pomade-crew/settings.json`. `terminals`, also
// when the file or the key is missing, is agents in Pomade's terminals; `own` is the engine's own sessions. The Owner
// writes the file by hand, or has Crew change this one key by the switch in the settings (`src/backend/switch/`).

import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { Sessions } from "../../engine/api.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

export const APP_SETTINGS = "Apps/pomade-crew/settings.json";

/** The file's settings, none when it is missing; or why it cannot be used. */
export function readAppSettings(workspace: string): { raw: Record<string, unknown> } | { problem: string } {
  try {
    const raw: unknown = JSON.parse(whenThere(() => readFileSync(join(workspace, APP_SETTINGS), "utf8")) ?? "{}");
    return typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { raw: raw as Record<string, unknown> } : { problem: "it is not a JSON object" };
  } catch (error) {
    return { problem: `it cannot be read: ${error instanceof Error ? error.message : String(error)}` };
  }
}

/** Reads the setting. Anything but its two values is terminals, and is said. */
export function readSessions(workspace: string, say: (words: string) => void): Sessions {
  const instead = (why: string): Sessions => {
    say(`${APP_SETTINGS}: ${why}; the crew works in terminals`);
    return "terminals";
  };
  const read = readAppSettings(workspace);
  if ("problem" in read) return instead(read.problem);
  const { sessions } = read.raw;
  if (sessions === "terminals" || sessions === "own") return sessions;
  if (sessions !== undefined) return instead(`"sessions" is ${JSON.stringify(sessions)}, not "terminals" or "own"`);
  return instead(existsSync(join(workspace, APP_SETTINGS)) ? `it has no "sessions"` : "there is no such file");
}

/**
 * Sets one key and leaves the rest of the file as the Owner wrote it. A reader sees the old file or the new one, never
 * a part. Why it was not written: a file that cannot be read is the Owner's to mend.
 */
export function writeAppSetting(workspace: string, key: string, value: string | boolean): { problem: string } | undefined {
  const file = join(workspace, APP_SETTINGS);
  const read = readAppSettings(workspace);
  if ("problem" in read) return read;
  const wanted = { ...read.raw, [key]: value };
  const text = whenThere(() => readFileSync(file, "utf8")) ?? "";
  // Their own spaces and lines stay, when the change of the one word gives just what is wanted.
  const written = JSON.stringify(value);
  const changed = key in read.raw ? text.replace(new RegExp(`("${key}"\\s*:\\s*)(?:"[^"\\\\]*"|true|false)`), (_, name: string) => `${name}${written}`) : text.replace(/\s*\}\s*$/, (end) => `,\n  "${key}": ${written}${end}`);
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
