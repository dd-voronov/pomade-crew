// A project's `.crew/` folder: Crew's settings of the project, in the project's main folder. It hides itself
// from git with a `.gitignore` of its own, so the project's is not touched. Crew makes what is missing at a
// start and never writes over what is there; a setting changes only when the Owner asks for it.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { DELIVERIES, RIGORS, type TaskDelivery, type TaskRigor } from "../tasks/record.ts";
import type { Done } from "./git.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";

export const CREW_FOLDER = ".crew";
export const SETTINGS_FILE = "settings.json";

export type CrewSettings = {
  /** How finished work is delivered: landed on the local main, or as a pull request. */
  delivery: TaskDelivery;
  /** How much care work gets that names no rigor of its own. */
  rigor: TaskRigor;
};

const DEFAULTS: CrewSettings = { delivery: "local-only", rigor: "standard" };

function writeMissing(path: string, text: string): void {
  try {
    writeFileSync(path, text, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  }
}

const fileOf = (project: string): string => join(project, CREW_FOLDER, SETTINGS_FILE);

/** The settings file's text; undefined when there is none, or it cannot be read. */
export function settingsText(project: string): string | undefined {
  try {
    return readFileSync(fileOf(project), "utf8");
  } catch {
    return undefined;
  }
}

/** What the file holds, whole; a project without one has nothing set. */
function readRaw(file: string): Done<{ raw: Record<string, unknown> }> {
  let raw: unknown;
  try {
    raw = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "{}");
  } catch (error) {
    return { ok: false, reason: `${file} cannot be read: ${error instanceof Error ? error.message : String(error)}.` };
  }
  return typeof raw === "object" && raw !== null && !Array.isArray(raw) ? { ok: true, raw: raw as Record<string, unknown> } : { ok: false, reason: `${file} is not a JSON object.` };
}

/** Reads a project's settings, and makes nothing. */
export function readSettings(project: string): Done<{ settings: CrewSettings }> {
  const file = fileOf(project);
  const read = readRaw(file);
  if (!read.ok) return read;
  const { delivery = DEFAULTS.delivery, rigor = DEFAULTS.rigor } = read.raw;
  const [knownDelivery, knownRigor] = [DELIVERIES.find((each) => each === delivery), RIGORS.find((each) => each === rigor)];
  if (!knownDelivery) return { ok: false, reason: `${file} has a delivery Crew does not know; it is one of ${DELIVERIES.join(", ")}.` };
  if (!knownRigor) return { ok: false, reason: `${file} has a rigor Crew does not know; it is one of ${RIGORS.join(", ")}.` };
  return { ok: true, settings: { delivery: knownDelivery, rigor: knownRigor } };
}

/** Makes what is missing of the project's `.crew/`. */
function makeFolder(project: string): Done {
  const folder = join(project, CREW_FOLDER);
  const file = fileOf(project);
  try {
    mkdirSync(folder, { recursive: true });
    // First, so git never sees the folder.
    writeMissing(join(folder, ".gitignore"), "*\n");
    writeMissing(file, `${JSON.stringify(DEFAULTS, null, 2)}\n`);
  } catch (error) {
    return { ok: false, reason: `${file} cannot be read: ${error instanceof Error ? error.message : String(error)}.` };
  }
  return { ok: true };
}

/** Makes what is missing of the project's `.crew/` and reads its settings. */
export function crewSettings(project: string): Done<{ settings: CrewSettings }> {
  const made = makeFolder(project);
  return made.ok ? readSettings(project) : made;
}

/** Changes these settings of the project and leaves the rest of its file as it is. */
export function changeSettings(project: string, changes: Partial<CrewSettings>): Done<{ settings: CrewSettings }> {
  const made = makeFolder(project);
  const read = made.ok ? readRaw(fileOf(project)) : made;
  if (!read.ok) return read;
  writeWhole(fileOf(project), `${JSON.stringify({ ...read.raw, ...changes }, null, 2)}\n`);
  return readSettings(project);
}
