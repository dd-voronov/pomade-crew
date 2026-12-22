// The settings a group's first mate changes when the Owner asks: its projects' rigor, delivery and access, and the model
// of each level of difficulty. A change always names where the Owner asked for it, which is looked up as for
// `--captain-words`; an idea of its own goes on a card first. Nobody else changes a setting by command: a crewmate never,
// and an agent of the Owner's not either, whose words nobody can look up.

import { join } from "node:path";

import type { AgentTabInfo, JsonValue } from "pomade-kit/protocol";
import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import type { Group, GroupProject } from "../groups/api.ts";
import { type ProjectSettings, type SettingsAnswer, type SettingsChange, SETTINGS_METHODS } from "../settings/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { CREWMATE_AGENTS_KEY, crewmateAgentsOf, LEVEL_NAMES, LEVELS, MODEL_TABLE_KEY, modelTableOf, withPick } from "../tasks/models.ts";
import { effortName, modelName } from "../tasks/modelTexts.ts";
import { AGENTS_APP, effortFor, isProjectRoster, modelsToChoose, ROSTER_OPTIONS } from "../tasks/projectRoster.ts";
import { DELIVERIES, RIGORS } from "../tasks/record.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { changeSettings, readSettings } from "./crewFolder.ts";
import type { OwnersWords } from "./directionSources.ts";
import { asJson, callerOf, invalid, neededText, type Params, paramsOf, textOf } from "./params.ts";
import { type AccessPlace, accessOf, setAccess } from "./projectAccess.ts";
import { refuse, Refused } from "./taskEdits.ts";
import type { WhoCalls } from "./whoCalls.ts";

export type MateSettingsOptions = AccessPlace & {
  who: WhoCalls["of"];
  group: (groupId: string) => Promise<Group | undefined>;
  ownersWords: OwnersWords;
  /** Pomade; undefined while it is away. */
  host: () => { state: Pick<HostClient["state"], "get" | "set">; apps: Pick<HostClient["apps"], "call"> } | undefined;
  tabs: () => Promise<readonly AgentTabInfo[]>;
  /** A project's access was written. */
  accessChanged: () => void;
  say: (words: string) => void;
};

export const SETTINGS_REFUSALS = {
  notTheMate: "Nothing was changed. Only a group's first mate changes or reads settings by command. The captain changes them on Crew's screen, or in a project's .crew/settings.json.",
  noGroup: "Nothing was changed. Pomade does not have this first mate's group now.",
  noWords: (why: string): string => `Nothing was changed. ${why} A setting changes on the captain's word alone: with an idea of your own, ask on a card.`,
  noProject: (named: string, projects: readonly GroupProject[]): string => `Nothing was changed. "${named}" is no project of your group. Its projects are ${projects.map(({ id, name }) => (id === name ? id : `${id} (${name})`)).join(", ")}.`,
  shipsNothing: (name: string): string => `Nothing was changed. ${name} has no git repository of its own: a crewmate works in its folder itself and ships nothing, so it has no rigor and no delivery.`,
  noRoster: "Nothing was changed. The Agents app gave no usable answer, so Crew cannot tell which models there are.",
  noModel: (model: string, models: readonly string[]): string => `Nothing was changed. No agent that may be a crewmate offers the model ${model}. They offer ${models.join(", ") || "none"}.`,
  noEffort: (model: string, effort: string, efforts: readonly string[]): string => `Nothing was changed. ${modelName(model)} does not take the effort ${effort}. ${efforts.length > 0 ? `It takes ${efforts.join(", ")}.` : "It takes none: leave --effort out."}`,
  noPomade: "Nothing was changed. Crew is not connected to Pomade.",
} as const;

/** The field as one of the words it may be. */
function oneOf<T extends string>(params: Params, name: string, words: readonly T[]): T | undefined {
  const text = textOf(params, name);
  return text === undefined ? undefined : (words.find((word) => word === text) ?? invalid(`${name} is one of ${words.join(", ")}.`));
}

function changeIn(raw: unknown): SettingsChange {
  const params = paramsOf(raw as JsonValue);
  const from = neededText(params, "from");
  const given = <T extends object>(fields: T): T => Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined)) as T;
  if (params.what === "project") {
    const change = given({ rigor: oneOf(params, "rigor", RIGORS), delivery: oneOf(params, "delivery", DELIVERIES), access: oneOf(params, "access", ["open", "read-only"] as const) });
    if (Object.keys(change).length === 0) invalid("a project's change names rigor, delivery or access.");
    return { what: "project", project: neededText(params, "project"), from, ...change } as SettingsChange;
  }
  if (params.what === "models") {
    const change = given({ model: textOf(params, "model"), effort: textOf(params, "effort") });
    if (Object.keys(change).length === 0) invalid("a change of the models names model or effort.");
    return { what: "models", level: oneOf(params, "level", LEVELS) ?? invalid("level is missing."), from, ...change } as SettingsChange;
  }
  return invalid("what is one of project, models.");
}

export function mateSettings({ workspace, git, who, group, ownersWords, host, tabs, accessChanged, say }: MateSettingsOptions): Record<string, ApiHandler> {
  const place: AccessPlace = { workspace, git };

  const groupOf = async (raw: Params): Promise<Group> => {
    const calls = who(callerOf(raw) ?? invalid("caller is missing."), await tabs());
    if (calls.is !== "mate") return refuse(SETTINGS_REFUSALS.notTheMate);
    return (await group(calls.groupId)) ?? refuse(SETTINGS_REFUSALS.noGroup);
  };

  const settingsOf = async (project: GroupProject): Promise<ProjectSettings> => {
    const { id, name, root } = project;
    const { access, worksIn } = await accessOf(place, project);
    if (worksIn === "folder") return { id, name, access, worksIn };
    const read = readSettings(join(workspace, root));
    return { id, name, access, worksIn, ...(read.ok ? read.settings : { problem: read.reason }) };
  };

  const changeProject = async ({ projects }: Group, { project: named, rigor, delivery, access }: Extract<SettingsChange, { what: "project" }>): Promise<string> => {
    const project = projects.find(({ id }) => id === named.trim()) ?? projects.find(({ name }) => name.toLowerCase() === named.trim().toLowerCase()) ?? refuse(SETTINGS_REFUSALS.noProject(named, projects));
    const { name, root } = project;
    const before = await accessOf(place, project);
    const did: string[] = [];
    if (rigor !== undefined || delivery !== undefined) {
      if (before.worksIn === "folder") refuse(SETTINGS_REFUSALS.shipsNothing(name));
      const made = changeSettings(join(workspace, root), { ...(rigor !== undefined ? { rigor } : {}), ...(delivery !== undefined ? { delivery } : {}) });
      if (!made.ok) return refuse(`Nothing was changed. ${made.reason}`);
      did.push(`${[...(rigor !== undefined ? [`rigor ${rigor}`] : []), ...(delivery !== undefined ? [`delivery ${delivery}`] : [])].join(" and ")} for work that starts or is filed from now on and names none of its own`);
    }
    if (access !== undefined) {
      await setAccess(place, project, access);
      accessChanged();
      if (access === "read-only") did.push("read-only: no crewmate starts there, and one at work goes on");
      else did.push(before.worksIn === "folder" ? "open for work: with no git of its own, one crewmate at a time works in its folder itself, with no branch and no undo" : "open for work");
    }
    return `${name} is changed: ${did.join("; ")}.`;
  };

  const changeModels = async ({ level, model, effort }: Extract<SettingsChange, { what: "models" }>): Promise<string> => {
    const pomade = host() ?? refuse(SETTINGS_REFUSALS.noPomade);
    const roster: unknown = await pomade.apps.call(AGENTS_APP, ROSTER_OPTIONS, {}).catch((error: unknown) => {
      if (!(error instanceof HostError)) throw error;
      say(`${AGENTS_APP} did not answer ${ROSTER_OPTIONS}: ${error.message}`);
      return undefined;
    });
    if (!isProjectRoster(roster)) return refuse(SETTINGS_REFUSALS.noRoster);
    const { models } = modelsToChoose(roster, crewmateAgentsOf(await pomade.state.get(CREWMATE_AGENTS_KEY)));
    // Read last, so nothing waits between here and the write but Pomade itself.
    const table = modelTableOf(await pomade.state.get(MODEL_TABLE_KEY));
    const [now] = table[level];
    const wanted = model ?? now.model;
    const found = models.find((each) => each.model === wanted || each.name.toLowerCase() === wanted.toLowerCase()) ?? refuse(SETTINGS_REFUSALS.noModel(wanted, models.map((each) => each.model)));
    const { efforts } = found;
    if (effort !== undefined && efforts !== null && !efforts.includes(effort)) refuse(SETTINGS_REFUSALS.noEffort(found.model, effort, efforts));
    const pick = { model: found.model, effort: effort ?? effortFor(efforts, now.effort) };
    await pomade.state.set(MODEL_TABLE_KEY, withPick(table, level, pick));
    return `The level ${LEVEL_NAMES[level]} (${level}) now runs on ${modelName(pick.model)}${efforts?.length === 0 ? "" : ` with the effort ${effortName(pick.effort)}`}, in every group. Crewmates at work keep their model.`;
  };

  const answered = async (work: () => Promise<SettingsAnswer | CrewmateAnswer>): Promise<JsonValue> => {
    try {
      return asJson(await work());
    } catch (error) {
      if (error instanceof Refused) return asJson({ status: "refused", refusal: error.message });
      throw error;
    }
  };

  return closedToOthers(
    {
      [SETTINGS_METHODS.read]: (raw) =>
        answered(async () => {
          const { projects } = await groupOf(paramsOf(raw));
          const pomade = host() ?? refuse(SETTINGS_REFUSALS.noPomade);
          const table = modelTableOf(await pomade.state.get(MODEL_TABLE_KEY));
          return { status: "ok", projects: await Promise.all(projects.map(settingsOf)), models: LEVELS.map((level) => ({ level, name: LEVEL_NAMES[level], model: table[level][0].model, effort: table[level][0].effort })) };
        }),
      [SETTINGS_METHODS.change]: (raw) =>
        answered(async () => {
          const request = paramsOf(raw);
          const change = changeIn(request.params);
          const its = await groupOf(request);
          const heard = ownersWords(its.id, change.from);
          if (typeof heard === "string") return refuse(SETTINGS_REFUSALS.noWords(heard));
          return { status: "answered", text: await (change.what === "project" ? changeProject(its, change) : changeModels(change)) };
        }),
    },
    [],
  );
}
