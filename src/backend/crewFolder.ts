// A project's `.crew/` folder: Crew's settings of the project, in the project's main folder. It hides itself
// from git with a `.gitignore` of its own, so the project's is not touched. Crew makes what is missing at a
// start and never writes over what is there.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DELIVERIES, type TaskDelivery } from "../tasks/record.ts";
import type { Done } from "./git.ts";

export const CREW_FOLDER = ".crew";
export const SETTINGS_FILE = "settings.json";

export type CrewSettings = {
  /** How finished work is delivered: landed on the local main, or as a pull request. */
  delivery: TaskDelivery;
};

const DEFAULTS: CrewSettings = { delivery: "local-only" };

function writeMissing(path: string, text: string): void {
  try {
    writeFileSync(path, text, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

/** Makes what is missing of the project's `.crew/` and reads its settings. */
export function crewSettings(project: string): Done<{ settings: CrewSettings }> {
  const folder = join(project, CREW_FOLDER);
  const file = join(folder, SETTINGS_FILE);
  let raw: unknown;
  try {
    mkdirSync(folder, { recursive: true });
    // First, so git never sees the folder.
    writeMissing(join(folder, ".gitignore"), "*\n");
    writeMissing(file, `${JSON.stringify(DEFAULTS, null, 2)}\n`);
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return { ok: false, reason: `${file} cannot be read: ${error instanceof Error ? error.message : String(error)}.` };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, reason: `${file} is not a JSON object.` };
  const { delivery = DEFAULTS.delivery } = raw as { delivery?: unknown };
  const known = DELIVERIES.find((each) => each === delivery);
  return known ? { ok: true, settings: { delivery: known } } : { ok: false, reason: `${file} has a delivery Crew does not know; it is one of ${DELIVERIES.join(", ")}.` };
}
