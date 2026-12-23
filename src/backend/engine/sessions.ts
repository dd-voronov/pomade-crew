// Whose sessions the crew works in: `sessions` in the workspace's `Apps/pomade-crew/settings.json`. `terminals`, also
// when the file or the key is missing, is agents in Pomade's terminals; `own` is the engine's own sessions.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { whenThere } from "../taskFiles.ts";

export type Sessions = "terminals" | "own";

const FILE = "Apps/pomade-crew/settings.json";

/** Reads the setting. What it can't make sense of is terminals, and is said. */
export function readSessions(workspace: string, say: (words: string) => void): Sessions {
  const instead = (why: string): Sessions => {
    say(`${FILE}: ${why}; the crew works in terminals`);
    return "terminals";
  };
  let read: unknown;
  try {
    read = JSON.parse(whenThere(() => readFileSync(join(workspace, FILE), "utf8")) ?? "{}");
  } catch (error) {
    return instead(`it cannot be read: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof read !== "object" || read === null || Array.isArray(read)) return instead("it is not a JSON object");
  const { sessions = "terminals" } = read as { sessions?: unknown };
  return sessions === "terminals" || sessions === "own" ? sessions : instead(`"sessions" is ${JSON.stringify(sessions)}, not "terminals" or "own"`);
}
