// What a crewmate does now, as the Owner sees it: one state, from what holds it, its open cards and its tab. No screen here.

import { withoutCodeMarks } from "../../cards/codeMarks";
import { dollarWords } from "./words";
import type { Held } from "../../tasks/held";
import type { CrewmateActivity, CrewUnitState, HistoryLine, Step, TaskInCrew, TaskProgram, TaskStatus } from "../../tasks/onScreen";

export type CrewState =
  | "working"
  | "pausing"
  | "asks"
  | "prompt"
  | "finished"
  | "idle"
  | "paused"
  | "held"
  | "cut-off"
  | "queued"
  | "closed"
  | "unknown"
  | "stopped"
  | "ended"
  | "broken"
  | "open"
  | "done"
  | "dropped"
  // Of a team lead.
  | "crew"
  | "paused-crew"
  | "test"
  // Of one of its crew.
  | "for-lead"
  | "paused-lead"
  | "cost-lead"
  // Of either.
  | "cost"
  // Of anybody.
  | "program";

/** Blue: at work. Amber: needs the Owner's decision. Green: finished. Grey: idle or held. Red: ended, by the Owner or an error. */
export type StateColour = "blue" | "amber" | "green" | "grey" | "red";

export type StateLook = { label: string; colour: StateColour; mark?: "?" | "✓" | "‖" | "■" | "!" | "$"; dashed?: true };

export const STATES: Readonly<Record<CrewState, StateLook>> = {
  working: { label: "Working", colour: "blue" },
  pausing: { label: "Pausing after this step", colour: "blue" },
  asks: { label: "Needs your decision", colour: "amber", mark: "?" },
  prompt: { label: "Needs you in its terminal", colour: "amber", mark: "?" },
  finished: { label: "Finished, needs your approval", colour: "green", mark: "✓" },
  idle: { label: "Idle", colour: "grey" },
  paused: { label: "Paused by you", colour: "grey", mark: "‖" },
  held: { label: "Paused by an agent", colour: "grey", mark: "‖" },
  "cut-off": { label: "Cut off when Pomade quit", colour: "grey", dashed: true },
  queued: { label: "Waits for its turn", colour: "grey", dashed: true },
  closed: { label: "Its session is closed", colour: "grey", dashed: true },
  unknown: { label: "Not known now", colour: "grey", dashed: true },
  stopped: { label: "Stopped by you", colour: "red", mark: "■" },
  ended: { label: "Stopped by an agent", colour: "grey", mark: "■" },
  broken: { label: "Broken", colour: "red", mark: "!" },
  open: { label: "Not started", colour: "grey", dashed: true },
  done: { label: "Done", colour: "green", mark: "✓" },
  dropped: { label: "Dropped", colour: "grey" },
  crew: { label: "Waits for its crew", colour: "blue" },
  "paused-crew": { label: "Paused by you, with its crew", colour: "grey", mark: "‖" },
  test: { label: "Merged, waits for your test", colour: "green", mark: "✓" },
  "for-lead": { label: "Waits for its team lead", colour: "grey" },
  "paused-lead": { label: "Paused with its team lead", colour: "grey", mark: "‖" },
  "cost-lead": { label: "Stopped at its team lead’s cost limit", colour: "grey", mark: "‖" },
  cost: { label: "At its cost limit", colour: "amber", mark: "$" },
  program: { label: "Its program works", colour: "blue" },
};

/** It, or a program of its own, is at work this moment. */
export const isBusy = (state: CrewState): boolean => state === "working" || state === "pausing" || state === "program";
/** The Owner holds it, or its team lead's limit does. */
export const isQuietlyHeld = (state: CrewState): boolean => state === "paused" || state === "paused-crew" || state === "paused-lead" || state === "cost-lead";

/** An open card of the task's that waits for the Owner's decision. */
export type AskingCard = { kind: "decision" | "merge"; title: string };

export type CrewFacts = {
  task: TaskStatus;
  held: Held | undefined;
  /** Why it has not started though it will by itself, in a few words; undefined for a task that will not. */
  queued: string | undefined;
  /** Absent for a task with no crewmate. */
  now: CrewmateActivity | undefined;
  card: AskingCard | undefined;
  /** Oldest first. */
  history: readonly HistoryLine[];
  /** How it stands in the crew, of Crew's own sessions alone. */
  inCrew?: Pick<TaskInCrew, "team" | "programs" | "cost"> & {
    /** Of one of a lead's crew: what its lead's read says of it. */
    unit?: CrewUnitState | undefined;
  };
};

/** Whether an agent asked for the last pause or stop: its line names the agent's tab. */
const byAgent = (history: readonly HistoryLine[], kind: "paused" | "stopped"): boolean => history.flatMap((line) => (line.kind === kind ? [line.from !== undefined] : [])).at(-1) ?? false;

function heldState({ state, withLead }: Held, history: readonly HistoryLine[], hasCrew: boolean): CrewState {
  if (state === "paused" && withLead) return "paused-lead";
  if (state === "paused" && hasCrew) return "paused-crew";
  if (state === "paused") return byAgent(history, "paused") ? "held" : "paused";
  if (state === "stopped") return byAgent(history, "stopped") ? "ended" : "stopped";
  return state;
}

export function crewState({ task, held, queued, now, card, history, inCrew: { team, programs, unit } = {} }: CrewFacts): CrewState {
  if (task === "done" || task === "dropped") return task;
  if (task === "open") return queued === undefined ? "open" : "queued";
  if (held) return heldState(held, history, (team?.size ?? 0) > 0);
  // Its own limit has a card for the Owner; its lead's has one on the lead.
  if (team?.state === "at-limit") return "cost";
  if (unit === "at-limit") return card ? "cost" : "cost-lead";
  if (now === "working") return "working";
  if (now === "needs-you") return "prompt";
  if (team?.state === "waits-for-test") return "test";
  if (card) return card.kind === "merge" ? "finished" : "asks";
  if (team?.state === "waits-for-crew") return "crew";
  if (programs && programs.length > 0) return "program";
  if (now === "idle") return unit === "idle" ? "for-lead" : "idle";
  return now === "closed" || now === "exited" ? "closed" : "unknown";
}

/** A task an open one waits on. */
export type WaitedTask = { key: string; status: TaskStatus };

/** Why a task that starts by itself has not: what of `waitsOn` is not done. Work that was dropped never will be. */
export function waitWords(waitsOn: readonly WaitedTask[]): string {
  const dropped = waitsOn.filter(({ status }) => status === "dropped");
  const keys = (tasks: readonly WaitedTask[]) => tasks.map(({ key }) => key).join(" and ");
  if (dropped.length > 0) return `waits on ${keys(dropped)}, which ${dropped.length === 1 ? "was" : "were"} dropped`;
  const left = waitsOn.filter(({ status }) => status !== "done");
  return left.length === 0 ? "starts in a moment" : `starts once ${keys(left)} ${left.length === 1 ? "is" : "are"} done`;
}

/** The steps of the newest plan a crewmate sent with a note of its progress. */
export const stepsOf = (history: readonly HistoryLine[]): readonly Step[] => history.flatMap((event) => (event.kind === "progress" && event.plan ? [event.plan] : [])).at(-1) ?? [];

/** What it said last of its work: a note of its progress or a report, in one line. */
function saidLast(history: readonly HistoryLine[]): string | undefined {
  const last = history.flatMap((event) => (event.kind === "progress" ? [event.text] : event.kind === "report" ? [event.summary ?? event.text] : [])).at(-1);
  return last?.split("\n").find((line) => line.trim() !== "")?.trim();
}

/** What its last words, said while it was at work, stand behind once it is not. */
const HELD_WORDS = { paused: "Paused", held: "Paused", "paused-crew": "Paused", "paused-lead": "Paused", "cost-lead": "Stopped", "cut-off": "Cut off", closed: "Closed" };

/** `Research, 4 of 6 done`, or of several programs all their parts. A program files its parts as it goes. */
export function programWords(programs: readonly TaskProgram[]): string {
  const { parts, done } = partsOf(programs);
  const name = programs.length === 1 && programs[0] ? withoutCodeMarks(programs[0].name) : `${programs.length} programs`;
  return parts === 0 ? `${name}, just started` : `${name}, ${done} of ${parts} done`;
}

export const partsOf = (programs: readonly TaskProgram[]): { parts: number; done: number } => ({ parts: programs.reduce((sum, { parts }) => sum + parts, 0), done: programs.reduce((sum, { done }) => sum + done, 0) });

function costWords({ team, cost }: NonNullable<CrewFacts["inCrew"]>): string {
  const spent = cost ? `spent about ${dollarWords(cost.totalUsd)}${cost.limitUsd === null ? "" : ` of ${dollarWords(cost.limitUsd)}`}` : "spent what it may";
  return `${spent}; it ${(team?.size ?? 0) > 0 ? "and its crew " : ""}stopped`;
}

/** What it does now, in a line under its state. */
export function nowWords(state: CrewState, { card, held, queued, history, inCrew = {} }: Pick<CrewFacts, "card" | "held" | "queued" | "history" | "inCrew">): string {
  const words = saidLast(history) ?? stepsOf(history).find((step) => step.state === "current")?.label;
  const said = words === undefined ? undefined : withoutCodeMarks(words);
  switch (state) {
    case "asks":
      return card ? withoutCodeMarks(card.title) : "waits for your answer";
    case "finished":
      return "waits for your approval";
    case "prompt":
      return "waits at a prompt in its terminal";
    case "queued":
      return queued ?? "starts by itself";
    case "broken":
      return "the session ended with an error";
    case "stopped":
    case "ended":
      return "the session was ended";
    case "pausing":
      // Why it does not know of the pause yet.
      return held?.waits ?? said ?? "has said nothing yet";
    case "test":
      return "waits until you have tried it";
    case "cost":
      return costWords(inCrew);
    case "program":
      return programWords(inCrew.programs ?? []);
    case "paused":
    case "held":
    case "paused-crew":
    case "paused-lead":
    case "cost-lead":
    case "cut-off":
    case "closed":
      return said === undefined ? "has said nothing yet" : `${HELD_WORDS[state]} · ${said}`;
    case "working":
    case "crew":
    case "for-lead":
    case "idle":
    case "unknown":
    case "open":
    case "done":
    case "dropped":
      return said ?? (state === "working" ? "has just started" : "has said nothing yet");
  }
}
