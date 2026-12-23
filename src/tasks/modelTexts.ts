// What an agent is told of the model its crewmate runs on: which one it got, why it is not its level's own, and
// why nothing could be started. Crew's own words, in the names a person reads.

import { type Candidate, LEVEL_NAMES, type Level } from "./models.ts";

const EFFORT_NAMES: Readonly<Record<string, string>> = { xhigh: "Extra high" };
const capital = (word: string): string => `${word.slice(0, 1).toUpperCase()}${word.slice(1)}`;

export const effortName = (effort: string): string => EFFORT_NAMES[effort] ?? capital(effort);
/** Claude Code's short names are read as names; a model named in full stays as it is written. */
export const modelName = (model: string): string => (/^[a-z]+$/.test(model) ? capital(model) : model);

/** Why a candidate is passed over: its limit is spent, or no agent takes its model or its effort any more. */
export type PassedOver = Candidate & ({ why: "used-up"; resetsAt: number | null } | { why: "no-model" | "no-effort" });

const MINUTE = 60_000;
const time = (at: Date, options: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat("en-GB", options).format(at);

/** The whole minute a limit is back by, never one before it. */
export const backBy = (resetsAt: number): number => Math.ceil(resetsAt / MINUTE) * MINUTE;

/** A time on this computer's clock, never earlier than it is: the hour alone today, with the weekday after it, and the date from a week on. */
export function whenWords(at: number, now: number): string {
  const then = new Date(backBy(at));
  const hour = time(then, { hour: "2-digit", minute: "2-digit" });
  if (then.toDateString() === new Date(now).toDateString()) return hour;
  const nextWeek = new Date(now);
  nextWeek.setHours(0, 0, 0, 0);
  nextWeek.setDate(nextWeek.getDate() + 7);
  const day = time(then, then < nextWeek ? { weekday: "long" } : { weekday: "long", day: "numeric", month: "long" });
  return `${day} at ${hour}`;
}

function passedWords(passed: PassedOver, now: number): string {
  const model = modelName(passed.model);
  switch (passed.why) {
    case "used-up":
      return `${model} is used up${passed.resetsAt === null ? "" : ` until ${whenWords(passed.resetsAt, now)}`}`;
    case "no-model":
      return `${model} is not offered any more`;
    case "no-effort":
      return `${model} does not take the effort ${effortName(passed.effort)} any more`;
  }
}

const listed = (ids: readonly string[]): string => ids.map((id) => `\`${id}\``).join(", ");

/** What a crewmate runs on. Without a `model` it is its agent's own; `why` is whole sentences on what the caller has to know of it. */
export type RunsOn = { agentId: string; level: Level; model?: string; effort?: string; why?: string };

export const modelTexts = {
  runsOn({ agentId, level, model, effort, why }: RunsOn): string {
    const on = model === undefined ? "its own model and effort" : `${modelName(model)}${effort === undefined ? "" : ` with the effort ${effortName(effort)}`}`;
    return ` The crewmate is the agent \`${agentId}\` on ${on}, for a task of the level ${LEVEL_NAMES[level]}.${why === undefined ? "" : ` ${why}`}`;
  },
  fallback: (passed: readonly PassedOver[], from: Level, now: number): string => `${passed.map((each) => passedWords(each, now)).join(", and ")}, so it runs on the model of the level ${LEVEL_NAMES[from]}.`,
  notChecked: "The Agents app gave no usable answer, so the limits were not checked.",
  notKnown: "How much of its limits is left is not known now.",
  notClaude: "Crew's levels choose among Claude's models alone, so none was set for this agent.",
  providerNotKnown: "The Agents app gave no usable answer, so Crew cannot tell whether this agent runs Claude's models: none was set, and the limits were not checked.",

  premiumNotAsked:
    "The level premium (On demand) is only for when the captain asked in words for an on demand model or the best one. If they did, make the call again with `--premium-ask`; if not, with `--intelligence high`, `medium` or `low`.",
  /** `off`: the agents that were not asked about, as their accounts allow no automatic starts. */
  noneLeft(level: Level, passed: readonly PassedOver[], now: number, off: readonly string[] = []): string {
    const resets = passed.flatMap((each) => (each.why === "used-up" && each.resetsAt !== null ? [each.resetsAt] : []));
    const back = resets.length > 0 ? `The first is back ${whenWords(Math.min(...resets), now)}.` : passed.some(({ why }) => why === "used-up") ? "When one is back is not known." : undefined;
    return [
      `No model is left for a task of the level ${LEVEL_NAMES[level]}: ${passed.map((each) => passedWords(each, now)).join("; ")}.`,
      ...(level === "premium" ? ["This level takes no other model in its place."] : []),
      ...(back === undefined ? [] : [`${back} Crew does not start the crewmate by itself then: make the call again.`]),
      ...(off.length > 0 ? [`${listed(off)} may have room, but Crew starts no crewmate on ${off.length === 1 ? "it: “Allow automatic starts” is off for its account" : "them: “Allow automatic starts” is off for their accounts"}. The captain can switch that on in the Agents app's settings.`] : []),
      ...(passed.some(({ why }) => why !== "used-up") ? ["The captain chooses the model of each level in Crew's settings."] : []),
    ].join(" ");
  },
  refused: (model: string, reason: string): string => `No crewmate may start on ${modelName(model)} now. ${reason}`,
  noneAllowed: "No agent may be a crewmate. The captain chooses the agents for crewmates in Crew's settings.",
  noneHere: (ticked: readonly string[]): string => `None of the agents that may be crewmates (${listed(ticked)}) is a Claude agent this project offers. The captain chooses the agents for crewmates in Crew's settings, and a project's agents in Pomade.`,
  notOffered: (agentId: string, offered: readonly string[]): string =>
    `This project does not offer an agent \`${agentId}\`. ${offered.length > 0 ? `It offers ${listed(offered)}.` : "It offers none."} The captain adds an agent to a project in Pomade.`,
};
