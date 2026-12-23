// Whose sessions the crew works in: `sessions` in the workspace's `Apps/pomade-crew/settings.json`. `terminals`, also
// when the file or the key is missing, is agents in Pomade's terminals; `own` is the engine's own sessions.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { whenThere } from "../taskFiles.ts";

export type Sessions = "terminals" | "own";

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

/** Reads the setting. What it can't make sense of is terminals, and is said. */
export function readSessions(workspace: string, say: (words: string) => void): Sessions {
  const instead = (why: string): Sessions => {
    say(`${APP_SETTINGS}: ${why}; the crew works in terminals`);
    return "terminals";
  };
  const read = readAppSettings(workspace);
  if ("problem" in read) return instead(read.problem);
  const { sessions = "terminals" } = read.raw;
  return sessions === "terminals" || sessions === "own" ? sessions : instead(`"sessions" is ${JSON.stringify(sessions)}, not "terminals" or "own"`);
}
