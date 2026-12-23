// Chooses what a crewmate runs on, right before its start: the agent, the model and the effort. The level's
// model is the user's choice, kept in Crew's state in Pomade; which agents the project offers, what each can run
// and which has room is the Agents app's to say. A limit nobody could tell holds no start back.

import type { JsonValue } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { StartParams } from "../tasks/api.ts";
import { type Candidate, candidatesOf, CREWMATE_AGENTS_KEY, crewmateAgentsOf, DEFAULT_LEVEL, type Level, MODEL_TABLE_KEY, modelTableOf } from "../tasks/models.ts";
import { modelTexts, type PassedOver, type RunsOn } from "../tasks/modelTexts.ts";
import { AGENTS_APP, type ChooseRequest, isChoice, isProjectRoster, MODELS_CHOOSE, ROSTER_OPTIONS, type RosterAgentOption } from "../tasks/projectRoster.ts";
import { DEFAULT_AGENT } from "../tasks/taskCall.ts";

export type ChooseHost = { state: Pick<HostClient["state"], "get">; apps: Pick<HostClient["apps"], "call"> };

export type ChooseOptions = {
  host: ChooseHost;
  say: (words: string) => void;
  now?: () => number;
  pause?: (ms: number) => Promise<void>;
};

/** `agentId` is the agent the caller named, which is then the only one. */
export type Wanted = { projectId: string; level: Level; agentId?: string };
export type Chosen = { ok: true; runsOn: RunsOn } | { ok: false; reason: string };

/** The provider whose models the levels hold. */
const CLAUDE = "claude";

/** Who an account belongs to is read within moments of Pomade's start: this many tries, a second apart. */
const READ_TRIES = 5;
const READ_PAUSE_MS = 1000;

const pauseFor = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms).unref());

/** The level a call asks for; undefined for `premium` the captain did not ask for. Their ask goes before any level the caller gives. */
export function levelOf({ intelligence, premium_ask }: Pick<StartParams, "intelligence" | "premium_ask">): Level | undefined {
  if (premium_ask) return "premium";
  return intelligence === "premium" ? undefined : (intelligence ?? DEFAULT_LEVEL);
}

const refuse = (reason: string): Chosen => ({ ok: false, reason });
const preferred = (ids: readonly string[]): string | undefined => (ids.includes(DEFAULT_AGENT) ? DEFAULT_AGENT : ids[0]);

/** Whether an agent runs this model and effort: what is not known of it does not count against it. */
function fits({ models }: RosterAgentOption, { model, effort }: Candidate): "yes" | "no-model" | "no-effort" {
  const found = models?.find((each) => each.model === model);
  if (!found) return models === null ? "yes" : "no-model";
  return found.efforts === null || found.efforts.length === 0 || found.efforts.includes(effort) ? "yes" : "no-effort";
}

const takesNoEffort = (agent: RosterAgentOption | undefined, { model }: Candidate): boolean => agent?.models?.find((each) => each.model === model)?.efforts?.length === 0;

const timeOf = (iso: string | null): number | null => {
  const at = iso === null ? Number.NaN : Date.parse(iso);
  return Number.isNaN(at) ? null : at;
};

export async function chooseModel({ host, say, now = Date.now, pause = pauseFor }: ChooseOptions, { projectId, level, agentId: named }: Wanted): Promise<Chosen> {
  const candidates = candidatesOf(level, modelTableOf(await host.state.get(MODEL_TABLE_KEY)));
  const ticked = crewmateAgentsOf(await host.state.get(CREWMATE_AGENTS_KEY));
  if (named === undefined && ticked.length === 0) return refuse(modelTexts.noneAllowed);

  /** What the Agents app answers; undefined when it does not, or not in the shape Crew reads. */
  const ask = async <T>(method: string, params: JsonValue, isAnswer: (value: unknown) => value is T): Promise<T | undefined> => {
    try {
      const answer: unknown = await host.apps.call(AGENTS_APP, method, params);
      if (isAnswer(answer)) return answer;
      say(`${AGENTS_APP} answered ${method} in a shape Crew does not read`);
    } catch (error) {
      // Anything else is Pomade gone, and the start with it.
      if (!(error instanceof HostError)) throw error;
      say(`${AGENTS_APP} did not answer ${method}: ${error.message}`);
    }
    return undefined;
  };

  const choiceOf = async (request: ChooseRequest) => {
    for (let tries = 1; ; tries += 1) {
      const choice = await ask(MODELS_CHOOSE, request, isChoice);
      if (choice?.chosen !== false || choice.code !== "not-read-yet" || tries === READ_TRIES) return choice;
      await pause(READ_PAUSE_MS);
    }
  };

  const roster = await ask(ROSTER_OPTIONS, { project: projectId }, isProjectRoster);
  if (!roster) {
    const [own] = candidates;
    const agentId = named ?? preferred(ticked);
    if (!own || agentId === undefined) return refuse(modelTexts.noneAllowed);
    // Settings offer Claude agents alone, so a ticked one is known to be one. Of any other nothing is known.
    if (agentId !== DEFAULT_AGENT && !ticked.includes(agentId)) return { ok: true, runsOn: { agentId, level, why: modelTexts.providerNotKnown } };
    return { ok: true, runsOn: { agentId, level, model: own.model, effort: own.effort, why: modelTexts.notChecked } };
  }

  const offered = named === undefined ? roster.agents.filter(({ agent, provider }) => provider === CLAUDE && ticked.includes(agent)) : roster.agents.filter(({ agent }) => agent === named);
  const [first] = offered;
  if (!first) return refuse(named === undefined ? modelTexts.noneHere(ticked) : modelTexts.notOffered(named, roster.agents.map(({ agent }) => agent)));
  if (first.provider !== CLAUDE) return { ok: true, runsOn: { agentId: first.agent, level, why: modelTexts.notClaude } };

  const passed: PassedOver[] = [];
  for (const candidate of candidates) {
    const { model, effort, from } = candidate;
    const fit = offered.map((agent) => fits(agent, candidate));
    const agents = offered.filter((_, at) => fit[at] === "yes").map(({ agent }) => agent);
    const [any] = agents;
    if (any === undefined) {
      passed.push({ ...candidate, why: fit.includes("no-effort") ? "no-effort" : "no-model" });
      continue;
    }
    const answer = await choiceOf({ project: projectId, model, agents });
    // An agent nobody asked about is no answer either.
    const choice = answer?.chosen && !agents.includes(answer.agent) ? undefined : answer;
    if (choice?.chosen === false && choice.code === "used-up") {
      passed.push({ ...candidate, why: "used-up", resetsAt: timeOf(choice.resetsAt) });
      continue;
    }
    if (choice?.chosen === false && choice.code !== "not-read-yet") return refuse(modelTexts.refused(model, choice.reason));
    const agentId = choice?.chosen ? choice.agent : (preferred(agents) ?? any);
    const why = [
      ...(passed.length > 0 ? [modelTexts.fallback(passed, from, now())] : []),
      ...(!choice ? [modelTexts.notChecked] : !choice.chosen || choice.band === "unknown" ? [modelTexts.notKnown] : []),
    ];
    const bare = takesNoEffort(offered.find(({ agent }) => agent === agentId), candidate);
    return { ok: true, runsOn: { agentId, level, model, ...(bare ? {} : { effort }), ...(why.length > 0 ? { why: why.join(" ") } : {}) } };
  }
  /** Off for every model alike: the switch is the account's. */
  const off = offered.filter(({ blocked }) => blocked?.code === "none-automatic").map(({ agent }) => agent);
  return refuse(modelTexts.noneLeft(level, passed, now(), off));
}
