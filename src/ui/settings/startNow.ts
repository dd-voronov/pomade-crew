// What a start of a level would get at this moment, in the words of the settings' column "A start right now".
// The start itself asks the Agents app again; this follows the same order from the answer the page has.

import { candidatesOf, type Level, type ModelPick, type ModelTable } from "../../tasks/models";
import { type ProjectRoster, type Refused, type RosterAgentOption, tickedAgents } from "../../tasks/projectRoster";
import { backBy, effortName } from "../../tasks/modelTexts";
import { untilTime } from "../core/time";
import { modelName } from "./choices";

/** `bad`: nothing would start. */
export type StartNow = { text: string; why: string; bad: boolean };

type Room = { agent: string; leftPercent: number | null };
/** `spent`: the next model is tried. `refused`: the start stops there. */
type Outcome = { is: "open"; room: Room } | { is: "spent"; why: "used-up" | "no-model" | "no-effort"; resetsAt: number | null } | { is: "refused"; by: Refused };

const REASONS: Partial<Record<string, string>> = {
  "none-automatic": "automatic starts are off",
  "not-signed-in": "not signed in",
  "settings-unusable": "the Agents app can’t read its settings",
};

function onAgent({ name, models, blocked }: RosterAgentOption, { model, effort }: ModelPick): Outcome {
  const found = models?.find((each) => each.model === model);
  if (models && !found) return { is: "spent", why: "no-model", resetsAt: null };
  if (found?.efforts?.length && !found.efforts.includes(effort)) return { is: "spent", why: "no-effort", resetsAt: null };
  const by = found ? found.blocked : blocked;
  if (!by) return { is: "open", room: { agent: name, leftPercent: found?.leftPercent ?? null } };
  if (by.code !== "used-up") return { is: "refused", by };
  const resetsAt = by.resetsAt === null ? NaN : Date.parse(by.resetsAt);
  return { is: "spent", why: "used-up", resetsAt: Number.isNaN(resetsAt) ? null : backBy(resetsAt) };
}

const earliest = (times: readonly (number | null)[]): number | null => times.reduce((first, each) => (first === null || (each !== null && each < first) ? each : first), null);

/** The pick on all of the agents: the one with the most left, else the word on them together, as the Agents app gives it. */
function onAgents(agents: readonly RosterAgentOption[], pick: ModelPick): Outcome {
  const outcomes = agents.map((agent) => onAgent(agent, pick));
  const open = outcomes.flatMap((each) => (each.is === "open" ? [each] : []));
  const [most] = open.sort((a, b) => (b.room.leftPercent ?? -1) - (a.room.leftPercent ?? -1));
  if (most) return most;
  const usedUp = outcomes.flatMap((each) => (each.is === "spent" && each.why === "used-up" ? [each] : []));
  if (usedUp.length > 0) return { is: "spent", why: "used-up", resetsAt: earliest(usedUp.map(({ resetsAt }) => resetsAt)) };
  const refused = outcomes.flatMap((each) => (each.is === "refused" ? [each] : []));
  const spent = outcomes.find(({ is }) => is === "spent");
  return refused.find(({ by }) => by.code === "not-read-yet") ?? refused[0] ?? spent ?? { is: "spent", why: "no-model", resetsAt: null };
}

/** `roster` is undefined while the Agents app is off. */
export function startNow(level: Level, table: ModelTable, roster: ProjectRoster | undefined, ticked: readonly string[], now: number): StartNow {
  if (ticked.length === 0) return { text: "No start", why: "no agent is chosen below", bad: true };
  if (!roster) return notKnown(candidatesOf(level, table), roster);
  const agents = tickedAgents(roster, ticked);
  if (agents.length === 0) return { text: "No start", why: "the agents chosen below are missing", bad: true };
  return startOf(candidatesOf(level, table), roster, agents, now, true);
}

/** Whose login the crew's own sessions run on: that account's agents, as far as the Agents app knows it. */
export type CrewLogin = { signedIn: boolean; agents: readonly string[] };

/** The same for a crew in its own sessions, which all work on one account. `candidates`: the row's model, then those it falls back to. */
export function crewStartNow(candidates: readonly ModelPick[], roster: ProjectRoster | undefined, { signedIn, agents }: CrewLogin, now: number): StartNow {
  if (!signedIn) return { text: "No start", why: "not signed in", bad: true };
  const there = roster ? tickedAgents(roster, agents) : [];
  return roster && there.length > 0 ? startOf(candidates, roster, there, now, false) : notKnown(candidates, roster);
}

const notKnown = ([first]: readonly ModelPick[], roster: ProjectRoster | undefined): StartNow => ({ text: first ? modelName(roster, first.model) : "", why: "limits not known", bad: false });

function startOf(candidates: readonly ModelPick[], roster: ProjectRoster, agents: readonly RosterAgentOption[], now: number, namesAgent: boolean): StartNow {
  const nameOf = (pick: ModelPick): string => modelName(roster, pick.model);
  const spent: { pick: ModelPick; why: "used-up" | "no-model" | "no-effort"; resetsAt: number | null }[] = [];
  const whyNot = (timed: boolean): string => {
    const [first] = spent;
    if (!first) return "";
    if (first.why === "no-model") return `${nameOf(first.pick)} is missing`;
    if (first.why === "no-effort") return `${effortName(first.pick.effort)} is missing for ${nameOf(first.pick)}`;
    return `${nameOf(first.pick)} is used up${timed && first.resetsAt !== null ? ` until ${untilTime(first.resetsAt, now)}` : ""}`;
  };
  for (const pick of candidates) {
    const outcome = onAgents(agents, pick);
    if (outcome.is === "spent") {
      spent.push({ pick, why: outcome.why, resetsAt: outcome.resetsAt });
      continue;
    }
    if (outcome.is === "refused") {
      if (outcome.by.code === "not-read-yet") return { text: nameOf(pick), why: "limits are being read", bad: false };
      return { text: "No start", why: REASONS[outcome.by.code] ?? outcome.by.reason, bad: true };
    }
    const { agent, leftPercent } = outcome.room;
    return { text: namesAgent ? `${nameOf(pick)} on ${agent}` : nameOf(pick), why: whyNot(true) || (leftPercent === null ? "limits not known" : `${Math.round(leftPercent)}% left`), bad: false };
  }
  const back = earliest(spent.map(({ resetsAt }) => resetsAt));
  // Two by name: a level may stop there while another level's model has room.
  const tried = spent.length === 2 ? spent.map(({ pick }) => nameOf(pick)).join(" and ") : "all three models";
  const all = `${tried} are used up${spent.every(({ why }) => why === "used-up") ? "" : " or missing"}`;
  return { text: back === null ? "No start" : `No start until ${untilTime(back, now)}`, why: spent.length > 1 ? all : whyNot(false), bad: true };
}
