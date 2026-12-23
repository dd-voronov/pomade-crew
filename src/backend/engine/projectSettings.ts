// The delivery and the rigor of a project with the crew in its own sessions: one value for both ways of working, in the
// project's `.crew/settings.json`, which the engine's own list of projects follows and changes. Which side changed is told
// by the value both had last.

import { changeSettings, type CrewSettings, readSettings } from "../crewFolder.ts";
import { DELIVERIES, RIGORS } from "../../tasks/record.ts";

/** As an engine has them; its deliveries are more than Crew's file knows. */
export type EngineSettings = { delivery: string; rigor?: string | null };

export type SettingsStep = {
  /** What the engine's project is to be changed to. */
  toEngine: Partial<CrewSettings>;
  /** What the file is to be changed to. */
  toFile: Partial<CrewSettings>;
  /** What both have then. */
  both: Partial<CrewSettings>;
  /** A value of the engine's that the file cannot hold. */
  unknown?: string;
};

/** What brings the two together: the side that changed since `last` wins, and the file where both did or nothing tells. */
export function settingsStep(file: CrewSettings, engine: EngineSettings, last: Partial<CrewSettings> = {}): SettingsStep {
  const step: SettingsStep = { toEngine: {}, toFile: {}, both: {} };
  const one = <Value extends string>(ofFile: Value, before: Value | undefined, now: string, known: readonly Value[], put: (side: "toEngine" | "toFile" | "both", value: Value) => void): void => {
    const ofEngine = known.find((each) => each === now);
    if (ofFile === now) return put("both", ofFile);
    if (before === undefined || ofFile !== before) {
      put("toEngine", ofFile);
      return put("both", ofFile);
    }
    if (ofEngine === undefined) step.unknown = now;
    else put("toFile", ofEngine);
    put("both", ofEngine ?? before);
  };
  one(file.delivery, last.delivery, engine.delivery, DELIVERIES, (side, value) => void (step[side].delivery = value));
  // With none of its own the engine works out one for each task; it is given the file's first, and a clearing after is the default.
  one(file.rigor, last.rigor, engine.rigor ?? (last.rigor === undefined ? "" : "standard"), RIGORS, (side, value) => void (step[side].rigor = value));
  return step;
}

/** Carries the step out for the project in `path`, and gives what both sides have then. */
export async function inStepWithFile(path: string, engine: EngineSettings, last: Partial<CrewSettings> | undefined, { configure, say }: { configure: (changes: Partial<CrewSettings>) => Promise<unknown>; say: (words: string) => void }): Promise<Partial<CrewSettings>> {
  const read = readSettings(path);
  if (!read.ok) throw new Error(read.reason);
  const { toEngine, toFile, both, unknown } = settingsStep(read.settings, engine, last);
  if (unknown !== undefined) say(`its delivery is ${unknown} here, which a crew in Pomade's terminals does not have: there it stays ${String(both.delivery)}`);
  if (Object.keys(toEngine).length > 0) await configure(toEngine);
  if (Object.keys(toFile).length > 0) {
    const changed = changeSettings(path, toFile);
    if (!changed.ok) throw new Error(changed.reason);
  }
  return both;
}
