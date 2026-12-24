// What a crewmate does now, as the Owner sees it: one state, from what holds it, its open cards and its tab. No screen here.

import { withoutCodeMarks } from "../../cards/codeMarks";
import type { Held } from "../../tasks/held";
import type { CrewmateActivity, HistoryLine, Step, TaskStatus } from "../../tasks/onScreen";

export type CrewState = "working" | "pausing" | "asks" | "prompt" | "finished" | "idle" | "paused" | "held" | "cut-off" | "queued" | "closed" | "unknown" | "stopped" | "ended" | "broken" | "open" | "done" | "dropped";

/** Blue: at work. Amber: needs the Owner's decision. Green: finished. Grey: idle or held. Red: ended, by the Owner or an error. */
export type StateColour = "blue" | "amber" | "green" | "grey" | "red";

export type StateLook = { label: string; colour: StateColour; mark?: "?" | "✓" | "‖" | "■" | "!"; dashed?: true };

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
};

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
};

/** Whether an agent asked for the last pause or stop: its line names the agent's tab. */
const byAgent = (history: readonly HistoryLine[], kind: "paused" | "stopped"): boolean => history.flatMap((line) => (line.kind === kind ? [line.from !== undefined] : [])).at(-1) ?? false;

function heldState({ state }: Held, history: readonly HistoryLine[]): CrewState {
  if (state === "paused") return byAgent(history, "paused") ? "held" : "paused";
  if (state === "stopped") return byAgent(history, "stopped") ? "ended" : "stopped";
  return state;
}

export function crewState({ task, held, queued, now, card, history }: CrewFacts): CrewState {
  if (task === "done" || task === "dropped") return task;
  if (task === "open") return queued === undefined ? "open" : "queued";
  if (held) return heldState(held, history);
  if (now === "working") return "working";
  if (now === "needs-you") return "prompt";
  if (card) return card.kind === "merge" ? "finished" : "asks";
  if (now === "idle") return "idle";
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
const HELD_WORDS = { paused: "Paused", held: "Paused", "cut-off": "Cut off", closed: "Closed" };

/** What it does now, in a line under its state. */
export function nowWords(state: CrewState, { card, held, queued, history }: Pick<CrewFacts, "card" | "held" | "queued" | "history">): string {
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
    case "paused":
    case "held":
    case "cut-off":
    case "closed":
      return said === undefined ? "has said nothing yet" : `${HELD_WORDS[state]} · ${said}`;
    case "working":
    case "idle":
    case "unknown":
    case "open":
    case "done":
    case "dropped":
      return said ?? (state === "working" ? "has just started" : "has said nothing yet");
  }
}
