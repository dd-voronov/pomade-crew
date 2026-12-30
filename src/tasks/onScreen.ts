// What Crew's screen reads of a task: the fields it shows of what `tasks.list` and `tasks.read` answer
// (`api.ts`). They are named apart, since the whole record's types reach into the ported process, which is
// written for Node alone. `onScreen.test.ts` holds the two together.

import type { Sessions } from "../engine/api.ts";
import type { Held } from "./held.ts";
import type { Level } from "./models.ts";
import type { StaysWhy } from "./stays.ts";
import type { TaskTimes } from "./times.ts";

export const SCREEN_METHODS = { list: "tasks.list", read: "tasks.read", stop: "tasks.stop", pause: "tasks.pause", continue: "tasks.continue", continueAll: "tasks.continueAll" } as const;

/** The event that tasks changed (`TASKS_CHANGED`). */
export const SCREEN_EVENT = "tasks.changed";

export type TaskStatus = "open" | "active" | "done" | "dropped";
export type CrewmateActivity = "working" | "needs-you" | "idle" | "exited" | "closed" | "unknown";
export type Step = { label: string; state: "done" | "current" | "next" | "skipped" };

/** A line of the task's history; the kinds the screen reads nothing of have their name alone. */
export type HistoryLine =
  | { at: number; kind: "progress"; text: string; plan?: Step[] }
  | { at: number; kind: "report"; text: string; summary?: string }
  /** `from` is the tab of the agent that asked for it; none when the Owner did. */
  | { at: number; kind: "stopped" | "paused"; from?: string }
  | {
      at: number;
      kind: "started" | "queued" | "message" | "followup" | "filed" | "landed" | "discarded" | "closed" | "continued" | "broken" | "cut-off" | "created" | "changed" | "not-started" | "settled";
    };

/**
 * What a team lead or one of its crew does now. `paused`: the Owner paused or stopped it, or it was cut off (`held` says
 * which); a lead's crew is held with it. `at-limit`: what it may cost is spent, its own or its lead's. `waits`: for
 * something that goes on by itself, such as its program or its checks. `idle`: its turn is over and nothing of its is under way.
 * `backlog`: it was put back there, as by "Stop here" at a cost limit. `waits-for-test`: a lead whose
 * work is merged, and whose card asks the Owner to test it.
 */
export type CrewUnitState = "queued" | "working" | "waits-for-crew" | "waits" | "needs-you" | "paused" | "at-limit" | "waits-for-test" | "idle" | "backlog" | "done" | "dropped";

/** One of a lead's crew. Those that finished stay in the list as `done` or `dropped`, however long ago; `size` leaves them out. */
export type CrewMember = {
  id: string;
  key: string;
  title: string;
  state: CrewUnitState;
  /** What it does now, waits for or said last, in a line. */
  line?: string;
  plan?: { done: number; of: number };
  programs?: TaskProgram[];
  costUsd: number;
};

/** A program that runs for a task. `parts`: those it has filed so far; it may file more. */
export type TaskProgram = { id: string; name: string; parts: number; done: number };

/** Who gave an agent its task or its start. `task`: the one it leads, works on or is, where it has one. */
export type StartingAgent = { is: "owner" | "mate" | "lead" | "crewmate" | "program"; task?: { id: string; key: string; title: string } };

/** Named where its task can be opened: that is in the project `projectId`. */
export type PlacedAgent = Pick<StartingAgent, "is"> & { task?: { id: string; key: string; title: string; projectId: string } };

/** What only Crew's own sessions tell of a task; a field that doesn't apply is absent. */
export type TaskInCrew = {
  role?: "lead";
  /** The id of the team lead over it. */
  lead?: string;
  /** Its agent is this specialist, by the name of its folder in `Agents/Crew-specialists`. */
  specialist?: string;
  /** On whose word its agent started first; absent before the start and where it is not known. */
  started?: PlacedAgent;
  /** Who wrote the task down, where that is not who started it. */
  filed?: PlacedAgent;
  /** It is a program, one of its parts, or a review, for the work of `task`, and no unit of the crew by itself. */
  helps?: { task: string; as: "program" | "part" | "review" };
  /** Steps of its plan; those it skipped don't count. */
  plan?: { done: number; of: number };
  programs?: TaskProgram[];
  /** By list prices. `totalUsd` has everything under it and is what `limitUsd` is held against; null is no limit. */
  cost?: { ownUsd: number; totalUsd: number; limitUsd: number | null };
  /** A lead's. `size`: its crewmates that are not closed, those that wait to start too; of them `atWork` and `needYou`. No review, program or part counts. */
  team?: { state: CrewUnitState; size: number; atWork: number; needYou: number; done: number };
};

export type ScreenTask = TaskInCrew & {
  id: string;
  projectId: string;
  key: string;
  title: string;
  status: TaskStatus;
  intent: { userWords: string };
  level?: Level;
  model?: string;
  effort?: string;
  /** `tabId` is absent for a session of Crew's own. */
  crewmate?: { tabId?: string; sessionId?: string };
  /** The ids of the tasks it waits on. */
  waitsOn?: string[];
  /** An open task with it starts by itself once what it waits on is done. */
  startPolicy?: "when-ready";
  createdAt: number;
};

export type ScreenTaskListRequest = { state: TaskStatus } & ({ groupId: string } | { projectId: string });
export type ScreenTaskList = { tasks: { id: string; status: "ok" | "newer" | "broken" }[] };

/** The task cannot be named or read. */
type NotRead = { status: "newer" | "broken" | "missing" | "several" };
type Refused = { status: "refused"; refusal: string };

export type ScreenTaskRequest = { projectId?: string; task: string };
export type ScreenTaskRead =
  /** `queued`: why it waits for its project's folder, a sentence. `session`: of one of Crew's own; another's is the Agents app's to tell. */
  | { status: "ok"; task: ScreenTask; crewmate?: CrewmateActivity; held?: Held; queued?: string; history: HistoryLine[]; times: TaskTimes | null; session?: SessionFacts; /** A team lead's, in the order they started. */ crew?: CrewMember[] }
  /** `off`: the way the crew does not work now has it; for sessions of Crew's own, may have it. */
  | (NotRead & { off?: Sessions });
/** What is known of a crewmate's session; each is null when it is not. */
export type SessionFacts = {
  /** Tokens in the context at the last turn, and the most it holds. */
  context: { used: number; window: number } | null;
  /** An estimate. */
  costUsd: number | null;
  /** The model's full id. */
  model: string | null;
  effort: string | null;
};
export type ScreenStop = { status: "stopped" } | (Refused & { why?: StaysWhy; paused?: true }) | NotRead;
export type ScreenPause = { status: "pausing" | "paused" } | Refused | NotRead;
export type ScreenContinue = { status: "sent-on" } | Refused | NotRead;
export type ScreenContinueAllRequest = { group: string };
/** `left`: those that were not sent on, each with a sentence that says why. */
export type ScreenContinueAll = { status: "done"; left: { key: string; reason: string }[] } | Refused;
