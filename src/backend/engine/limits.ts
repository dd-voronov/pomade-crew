// The Owner's limits in the workspace's `Apps/pomade-crew/settings.json`: read whenever they are asked for, so a change by a
// page, a Group Leader or by hand holds from the next use, in every group's engine alike. The most crewmates at work is
// given out in `crewPlaces.ts`; the engines read the others themselves.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import type { EngineAppLimitChoices, EngineAppLimits } from "../../engine/contract.ts";
import { type CrewLimits, isChoosableCrewmates, isCostLimit, isCrewmates, isSummaryPoint, LIMIT_DEFAULTS, LIMIT_METHODS, MOST_CREWMATES } from "../../engine/limits.ts";
import { APP_SETTINGS, readAppSettings, writeAppSetting } from "./sessions.ts";

const RULES: { readonly [K in keyof CrewLimits]: { is: (value: unknown) => boolean; what: string; meaning: string } } = {
  crewmates: { is: isCrewmates, what: "a whole number above 0", meaning: `at most ${LIMIT_DEFAULTS.crewmates} crewmates work at a time` },
  taskCostLimit: { is: isCostLimit, what: `an amount above 0 in whole cents, or "none"`, meaning: `a task asks at $${LIMIT_DEFAULTS.taskCostLimit}` },
  leadCostLimit: { is: isCostLimit, what: `an amount above 0 in whole cents, or "none"`, meaning: `a team lead with its crew asks at $${LIMIT_DEFAULTS.leadCostLimit}` },
  summaryPoint: { is: isSummaryPoint, what: "one of the points the settings offer", meaning: "long conversations are summed up at Crew's own point" },
};
const KEYS = Object.keys(RULES) as (keyof CrewLimits)[];

export type LimitSettings = {
  read: () => CrewLimits;
  handlers: Record<string, (params: JsonValue) => Promise<JsonValue>>;
  /** For one group's engine, from its start to `end`; `name` is the group's. */
  forEngine: (name: () => string) => EngineAppLimits & { end: () => void };
  /** Hears each change by a page or a Group Leader, until the end it gives. */
  onChange: (hear: () => void) => () => void;
};

type LimitSettingsOptions = { workspace: string; /** Tells the screens. */ changed: () => void; say: (words: string) => void };

/** One limit as the file has it. What can't be made sense of is the default, and is said once. */
export function limitSetting<K extends keyof CrewLimits>(workspace: string, key: K, say: (words: string) => void): () => CrewLimits[K] {
  const { is, what, meaning } = RULES[key];
  let said = "";
  return () => {
    const read = readAppSettings(workspace);
    const value = "raw" in read ? (read.raw[key] ?? LIMIT_DEFAULTS[key]) : undefined;
    const isIt = is(value);
    const problem = isIt ? "" : `${APP_SETTINGS}: ${"problem" in read ? read.problem : `"${key}" is ${JSON.stringify(value)}, not ${what}`}; ${meaning}`;
    if (problem !== said && problem !== "") say(problem);
    said = problem;
    return isIt ? (value as CrewLimits[K]) : LIMIT_DEFAULTS[key];
  };
}

type Cost = EngineAppLimitChoices["taskCost"];
const forEngines = (cost: number | "none"): Cost => (cost === "none" ? { none: true } : { usd: cost });
/** The engine takes any amount; Crew keeps whole cents. */
const kept = (cost: Cost): number | "none" => ("none" in cost ? "none" : Math.max(0.01, Math.round(cost.usd * 100) / 100));
const ofEngine = ({ taskCost, leadCost, summaryPoint }: Partial<EngineAppLimitChoices>): Partial<CrewLimits> => ({
  ...(taskCost ? { taskCostLimit: kept(taskCost) } : {}),
  ...(leadCost ? { leadCostLimit: kept(leadCost) } : {}),
  ...(summaryPoint === undefined ? {} : { summaryPoint }),
});

export function limitSettings({ workspace, changed, say }: LimitSettingsOptions): LimitSettings {
  const crewmates = limitSetting(workspace, "crewmates", say);
  const taskCostLimit = limitSetting(workspace, "taskCostLimit", say);
  const leadCostLimit = limitSetting(workspace, "leadCostLimit", say);
  const summaryPoint = limitSetting(workspace, "summaryPoint", say);
  const hearers = new Set<() => void>();
  const read = (): CrewLimits => ({ crewmates: crewmates(), taskCostLimit: taskCostLimit(), leadCostLimit: leadCostLimit(), summaryPoint: summaryPoint() });
  const save = (limits: Partial<CrewLimits>): void => {
    for (const key of KEYS) {
      const value = limits[key];
      const failed = value === undefined ? undefined : writeAppSetting(workspace, key, value);
      if (failed) throw new HostError("io-error", `${APP_SETTINGS} was left as it is: ${failed.problem}`);
    }
    for (const hear of [...hearers]) hear();
    changed();
  };
  const onChange = (hear: () => void): (() => void) => {
    hearers.add(hear);
    return () => void hearers.delete(hear);
  };
  return {
    read,
    onChange,
    handlers: {
      [LIMIT_METHODS.read]: () => Promise.resolve(read()),
      [LIMIT_METHODS.set]: (params) => {
        const given = typeof params === "object" && params !== null && !Array.isArray(params) ? params : {};
        const named = Object.keys(given);
        if (named.length === 0) throw new HostError("invalid-params", `Give one or more of: ${KEYS.join(", ")}.`);
        for (const key of named) {
          const rule = KEYS.includes(key as keyof CrewLimits) ? RULES[key as keyof CrewLimits] : undefined;
          if (!rule) throw new HostError("invalid-params", `There is no limit "${key}".`);
          if (!rule.is(given[key])) throw new HostError("invalid-params", `"${key}" takes ${rule.what}.`);
          if (key === "crewmates" && !isChoosableCrewmates(given[key])) throw new HostError("invalid-params", `"${key}" takes ${rule.what}, at most ${MOST_CREWMATES}.`);
        }
        save(given as Partial<CrewLimits>);
        return Promise.resolve(read());
      },
    },
    forEngine: (name) => {
      let end = (): void => {};
      return {
        now: () => ({ taskCost: forEngines(taskCostLimit()), leadCost: forEngines(leadCostLimit()), summaryPoint: summaryPoint() }),
        save: (choices) => save(ofEngine(choices)),
        had(choices) {
          const file = readAppSettings(workspace);
          if ("problem" in file) return;
          const wanted = Object.entries(ofEngine(choices)).filter(([key]) => file.raw[key] === undefined);
          if (wanted.length === 0) return;
          save(Object.fromEntries(wanted) as Partial<CrewLimits>);
          say(`${name()}: its own limits hold for all groups from now on: ${wanted.map(([key, value]) => `${key} ${value}`).join(", ")}`);
        },
        onChange(hear) {
          end();
          end = onChange(hear);
        },
        end: () => end(),
      };
    },
  };
}
