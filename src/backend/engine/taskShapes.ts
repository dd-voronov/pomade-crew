// A task of the engine's in the shapes Crew's screens read (`src/tasks/onScreen.ts`). The engine's own fields are read
// here and nowhere else of the backend.

import type { HeldState } from "../../tasks/held.ts";
import type { Level } from "../../tasks/models.ts";
import type { CrewmateActivity, HistoryLine, ScreenTask, ScreenTaskRead, Step, TaskInCrew, TaskStatus } from "../../tasks/onScreen.ts";
import type { TaskTimes } from "../../tasks/times.ts";
import type { WaitingLane } from "../../engine/contract.ts";
import { untilClock } from "../macClock.ts";
import type { CrewShown } from "./leadShapes.ts";

type Wait = { kind: "dependency" | "checks" | "run" | "job" | "allowance" | "start" | "decision" | "backlog"; label: string; next?: { kind: string; at: number } };

/** What is read of a task on the engine's board (`inf:tasks:board`). */
export type EngineTask = {
  id: string;
  /** Only `work` is a crewmate's: the others are the engine's own records of a card, a decision or an answered message. */
  kind: "work" | "question" | "decision" | "operation";
  key: string;
  title: string;
  status: TaskStatus;
  activity: "starting" | "running" | "idle" | "interrupted" | null;
  startPolicy: "when-ready" | "on-request";
  waits?: Wait[];
  /** Keys of the open tasks it waits on. */
  blockedBy: string[];
  startAttempt?: { phase: string; since: number };
  startNotice?: { reason: string };
  /** Its card that waits for the Owner's decision. */
  waitingCardId?: string | null;
  /** Since when a task that had started lies in the backlog again. */
  backlogSince?: number;
  queueWait?: { line: string };
  tier: Level | null;
  /** With the provider before it: `anthropic-claude/claude-opus-5-6`. */
  model: string | null;
  outcomeSummary: string | null;
  createdAt: number;
  updatedAt: number;
  startedAt: number | null;
  closedAt: number | null;
};

type Lane = "working" | "checks" | "review" | "waiting-on-you" | "waiting-in-line" | "merging" | "nothing-recorded";
/** What is read of one task whole (`inf:tasks:detail`). */
export type EngineTaskWhole = EngineTask & {
  intent: { userWords: string } | null;
  plan: { items: (Step & { short: string })[]; at: number } | null;
  /** The last sentence the crewmate wrote. */
  said?: { at: number; text: string } | null;
  time?: { lanes: { lane: Lane; spans: { from: number; to: number }[]; totalMs: number }[] };
  reasoning?: { level: string };
  cost?: { usd: number };
};

const listed = (keys: readonly string[]): string => (keys.length < 3 ? keys.join(" and ") : `${keys.slice(0, -1).join(", ")} and ${keys.at(-1) ?? ""}`);

/** What a crewmate whose turn is over waits for, in a few words. */
function waitWords([wait]: readonly Wait[], now: number): string | undefined {
  switch (wait?.kind) {
    case undefined:
    // The screen says these by the card and by the task's state.
    case "decision":
    case "backlog":
      return undefined;
    case "dependency":
      return `waits on ${wait.label}`;
    case "checks":
      return "waits for its checks";
    case "run":
    case "job":
      return `waits for ${/^background work$/i.test(wait.label) ? "a program it started" : wait.label}`;
    case "allowance":
      return wait.next ? `waits for the allowance until ${untilClock(wait.next.at, now)}` : "waits for the allowance";
    case "start":
      return wait.next ? `goes on at ${untilClock(wait.next.at, now)}` : "goes on by itself";
  }
}

/** Why an open task that starts by itself has not; undefined for one that waits for somebody to start it. */
export function queuedWords({ status, startPolicy, startAttempt, startNotice, queueWait, blockedBy }: EngineTask): string | undefined {
  if (status !== "open") return undefined;
  if (startAttempt) return "starts in a moment";
  if (startPolicy !== "when-ready") return undefined;
  if (startNotice) return startNotice.reason;
  if (blockedBy.length > 0) return `starts once ${listed(blockedBy)} ${blockedBy.length === 1 ? "is" : "are"} done`;
  return queueWait?.line ?? "starts in a moment";
}

function heldOf({ held, crashed, ending }: WaitingLane): HeldState {
  if (held === "paused") return ending ? "pausing" : "paused";
  if (held === "stopped") return "stopped";
  return crashed ? "broken" : "cut-off";
}

const modelOf = ({ model }: EngineTask): string | null => model && model.slice(model.indexOf("/") + 1);

const ACTIVITY: Record<NonNullable<EngineTask["activity"]>, CrewmateActivity> = { starting: "working", running: "working", idle: "idle", interrupted: "closed" };

export const isAtWork = ({ activity }: Pick<EngineTask, "activity">): boolean => activity === "running" || activity === "starting";

/** What it does now, waits for or said last. The step it named is a better word for its work than a sentence out of the middle of it. */
export const doingWords = (task: Pick<EngineTask, "activity" | "waits" | "outcomeSummary">, step: string | undefined, said: string | undefined, now: number): string | undefined =>
  isAtWork(task) ? (step ?? said) : (waitWords(task.waits ?? [], now) ?? task.outcomeSummary ?? said);

/** Its steps and what it said or waits for last, as the lines of a history. */
function historyOf(task: EngineTaskWhole, now: number): HistoryLine[] {
  const { plan, said, startedAt, updatedAt } = task;
  if (startedAt === null) return [];
  const doing = doingWords(task, plan?.items.find(({ state }) => state === "current")?.short, said?.text, now);
  return [
    { at: startedAt, kind: "started" },
    ...(plan || doing !== undefined ? [{ at: updatedAt, kind: "progress" as const, text: doing ?? "", ...(plan ? { plan: plan.items.map(({ label, state }) => ({ label, state })) } : {}) }] : []),
  ];
}

function timesOf({ startedAt, closedAt, time }: EngineTaskWhole, now: number): TaskTimes | null {
  if (startedAt === null) return null;
  const turnaround = Math.max(0, (closedAt ?? now) - startedAt);
  /** Of the time since the start alone: a lane may begin at the filing. */
  const since = (...lanes: Lane[]): number => (time?.lanes ?? []).filter(({ lane }) => lanes.includes(lane)).reduce((sum, { spans }) => sum + spans.reduce((all, { from, to }) => all + Math.max(0, to - Math.max(from, startedAt)), 0), 0);
  const parts = time ? { working: since("working"), waiting: since("waiting-on-you"), paused: 0, stopped: 0, idle: since("checks", "review", "waiting-in-line", "merging") } : null;
  return { startedAt, closedAt, turnaround, parts, unrecorded: since("nothing-recorded"), reviewing: null };
}

export function screenTask(task: EngineTaskWhole, projectId: string, inCrew: TaskInCrew = {}): ScreenTask {
  const { id, key, title, status, tier, startPolicy, startedAt, createdAt, intent, reasoning } = task;
  const model = modelOf(task);
  return {
    id,
    projectId,
    key,
    title,
    status,
    intent: { userWords: intent?.userWords ?? "" },
    ...(tier === null ? {} : { level: tier }),
    ...(model === null ? {} : { model }),
    ...(reasoning ? { effort: reasoning.level } : {}),
    ...(startedAt === null ? {} : { crewmate: {} }),
    ...(startPolicy === "when-ready" ? { startPolicy } : {}),
    createdAt,
    ...inCrew,
  };
}

export function screenRead(task: EngineTaskWhole, projectId: string, waiting: WaitingLane | undefined, now: number, { crew, ...inCrew }: CrewShown = {}): Extract<ScreenTaskRead, { status: "ok" }> {
  const queued = queuedWords(task);
  const isActive = task.status === "active";
  return {
    status: "ok",
    task: screenTask(task, projectId, inCrew),
    ...(isActive ? { crewmate: task.activity === null ? "closed" : ACTIVITY[task.activity] } : {}),
    ...(isActive && waiting ? { held: { state: heldOf(waiting), since: task.updatedAt, ...(inCrew.lead !== undefined && waiting.held && !waiting.own ? { withLead: true as const } : {}) } } : {}),
    ...(queued === undefined ? {} : { queued }),
    history: historyOf(task, now),
    times: timesOf(task, now),
    session: { context: null, costUsd: task.cost?.usd ?? null, model: modelOf(task), effort: task.reasoning?.level ?? null },
    ...(crew ? { crew } : {}),
  };
}
