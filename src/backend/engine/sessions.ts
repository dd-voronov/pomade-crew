// Whose sessions the crew works in: `sessions` in the workspace's `Apps/pomade-crew/settings.json`. `terminals`, also
// when the file or the key is missing, is agents in Pomade's terminals; `own` is the engine's own sessions. The Owner
// writes the file by hand; Crew reads it and never writes it.

import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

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

const LAST_WAY = "sessions.json";

/**
 * The name of a run of Pomade for what is held after a restart, from Pomade's own (`startId`). The crew's way of
 * working is kept in the app's machine-local state with a mark made at each change of it, and the mark is a part of the
 * name: what waited on the way that was off is held as after a restart, also when Pomade itself went on.
 */
export function runsOf(state: string, sessions: Sessions, say: (words: string) => void): (startId: string) => string {
  const file = join(state, LAST_WAY);
  let since = "";
  try {
    const text = whenThere(() => readFileSync(file, "utf8"));
    const last = text === undefined ? { sessions, since } : (JSON.parse(text) as { sessions?: unknown; since?: unknown } | null);
    since = last?.sessions === sessions && typeof last.since === "string" ? last.since : randomBytes(4).toString("hex");
  } catch (error) {
    say(`how the crew worked last cannot be read: ${String(error)}`);
    since = randomBytes(4).toString("hex");
  }
  writeWhole(file, `${JSON.stringify({ sessions, since })}\n`);
  return (startId) => (since === "" ? startId : `${startId} ${since}`);
}
