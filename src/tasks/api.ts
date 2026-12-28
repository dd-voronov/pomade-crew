// What Crew's backend answers about tasks (the manifest's `api`): the names and shapes its command shares
// with it. Types and names only, so any side may read it.

import type { Caller } from "../cards/api.ts";
import type { Ratings } from "../directions/ratings.ts";
import type { Held } from "./held.ts";
import type { Level } from "./models.ts";
import type { RunsOn } from "./modelTexts.ts";
import type { LeftOut, TaskDelivery, TaskRecord, TaskRigor, TaskState } from "./record.ts";
import type { StaysWhy } from "./stays.ts";
import type { TaskTimes } from "./times.ts";

export const TASK_METHODS = {
  /** `StartRequest` → `StartAnswer`: records a task and starts its crewmate. */
  start: "tasks.start",
  /** `TaskListRequest` → `TaskList`: a project's tasks from the index. */
  list: "tasks.list",
  /** `TaskReadRequest` → `TaskReadAnswer`: one task whole, from its files. */
  read: "tasks.read",
  /** `SendRequest` → `SendAnswer`: hands a text to the task's crewmate. */
  send: "tasks.send",
  /** `StopRequest` → `StopAnswer`: ends the task's crewmate at once, a turn of its cut short; the task and its worktree stay. */
  stop: "tasks.stop",
  /** `PauseRequest` → `PauseAnswer`: has the crewmate finish the step it is on and wait. */
  pause: "tasks.pause",
  /** `ContinueRequest` → `ContinueAnswer`: sends a held crewmate on, its session opened again when it ended. */
  continue: "tasks.continue",
  /** `ContinueAllRequest` → `ContinueAllAnswer`: sends on every crewmate a restart of Pomade cut off, and no other. */
  continueAll: "tasks.continueAll",
  /** `CrewmateRequest` → `CrewmateAnswer`: a crewmate's report on its task. */
  report: "tasks.report",
  /** `CrewmateRequest` → `CrewmateAnswer`: a line, and the plan, on the history of the crewmate's task. */
  progress: "tasks.progress",
  /** `CrewmateRequest` → `CrewmateAnswer`: records a task the crewmate found, which nobody has started. */
  followup: "tasks.followup",
  /** `CrewmateRequest` → `CrewmateAnswer`: one task by key, or a list by filters, as text for an agent. */
  query: "tasks.query",
  /** `CrewmateRequest` → `CrewmateAnswer`, the Group Leader's calls (`src/tasks/groupLeaderCall.ts`): files a task. */
  create: "tasks.create",
  /** Changes a task, starts one that is filed, or drops it. */
  update: "tasks.update",
  /** Records or removes a link between two tasks. */
  link: "tasks.link",
  /** Closes a task as done, or discards it. */
  settle: "tasks.settle",
} as const;

/** The Owner's answer when the local main is behind GitHub's: move it forward first, or start from it as it is. */
export type MainChoice = "pull" | "as-is";

/** The fields of a start, as the command's flags give them (`START_CALL.parameters`). */
export type StartParams = {
  title: string;
  goal: string;
  user_words?: string;
  constraints?: { kind: string; text?: string }[];
  delivery_note?: string;
  result_schema?: Record<string, unknown>;
  rigor?: TaskRigor;
  intelligence?: Level;
  premium_ask?: boolean;
  delivery?: TaskDelivery;
  main?: MainChoice;
  ticket?: string;
  agent?: string;
};
export type StartRequest = { caller: Caller; params: StartParams };
export type StartAnswer =
  /** The crewmate's tab is open and its prompt on the way. `worktree` is absolute, and with no `branch` the project's folder itself; `pulled` is how many commits the local main was moved forward by first. */
  | { status: "started"; id: string; key: string; title: string; branch?: string; worktree: string; runsOn: RunsOn; pulled?: number }
  /** The task is recorded and starts by itself once the project's folder is free; the reason, a sentence, says what has it now. */
  | { status: "queued"; id: string; key: string; title: string; folder: string; reason: string }
  /** Nothing was started, and nothing is left of the start unless the words say so. They are for the agent. */
  | { status: "refused"; refusal: string }
  /** The call does not have the shape of a start. */
  | { status: "invalid"; message: string };

/** Which project's tasks: the one named, else the one the caller's tab is in now, else every project's. */
type Scope = { projectId?: string; caller?: Caller };
/** A file Crew cannot read is in no state, so it is in every answer, whatever state is asked for. */
export type TaskListRequest = Scope & { /** The tasks of a top-level group, whichever projects they are in; it goes before the scope. */ groupId?: string; state?: TaskState; limit?: number };
/** `task` is a task's key or its id. A key is looked for in the scope first, then everywhere. */
export type TaskReadRequest = Scope & { task: string };

/** A task as the index knows it. A file it cannot read is a row too: `newer` or `broken`. */
export type TaskRow = {
  /** The file's path under the tasks folder; it names one task, whatever the file holds. */
  path: string;
  /** From the folder's name; the folder's whole name when it names no task. */
  key: string;
  id: string;
  /** The project's id, from the folder; null when the folder names none. */
  projectId: string | null;
} & (
  | {
      status: "ok";
      title: string;
      goal: string;
      state: TaskState;
      ticket: string | null;
      /** The top-level group whose work it is, null for none; `tasks.list` names it always, the index when the record does. */
      groupId?: string | null;
      agentId: string | null;
      tabId: string | null;
      sessionId: string | null;
      /** The agent that started it. */
      starterTabId: string | null;
      starterSessionId: string | null;
      branch: string | null;
      createdAt: number;
      updatedAt: number;
      closedAt: number | null;
    }
  /** Why it cannot be read, for a person. */
  | { status: "newer" | "broken"; reason: string }
);

/** `count` is every match; `tasks` stops at the limit. */
export type TaskList = { count: number; tasks: ListedTask[] };

/**
 * What the crewmate does now, as Pomade tells it: its tab's state; `closed` when no tab holds its session;
 * `unknown` while Pomade does not say.
 */
export type CrewmateNow = "working" | "needs-you" | "idle" | "exited" | "closed" | "unknown";
/**
 * `crewmate` is absent for a task that has none, or whose file cannot be read; `held` is there while something holds
 * it. `queued`: the task starts by itself once the project's folder is free; a sentence says what it waits for.
 */
export type ListedTask = TaskRow & { crewmate?: CrewmateNow; held?: Held; queued?: string };

/** A line of a task's history, `history.jsonl` beside its file, but for the changes of its state (`StateEvent`). */
export type TaskEvent =
  /** With no `branch` it works in the project's folder itself. */
  | { at: number; kind: "started"; agentId: string; tabId: string; branch?: string }
  /** It waits for the project's folder; the reason is what had it then. */
  | { at: number; kind: "queued"; reason: string }
  /** `from` is the tab of the agent that sent it; without it the Owner did. */
  | { at: number; kind: "message"; text: string; from?: string }
  | ReportEvent
  | { at: number; kind: "progress"; text: string; plan?: PlanItem[] }
  /** On the task whose crewmate filed a follow-up: which one, and whether this task waits on it. */
  | { at: number; kind: "followup"; key: string; title: string; blocks: boolean }
  /** On the follow-up: the task it was found in, and why it is needed. */
  | { at: number; kind: "filed"; origin: string; why: string }
  | CardEvent
  | DirectionEvent
  | GroupLeaderEvent
  /** The crewmate's session was ended, by Stop or by hand; the task and its worktree stay. */
  | { at: number; kind: "stopped"; from?: string; by?: "captain" }
  /** The crewmate was told to pause, or was sent on: by the agent in the tab `from`, or by the Owner. */
  | { at: number; kind: "paused" | "continued"; from?: string; by?: "captain" }
  /** Its session ended by an error, or while it was at work as Pomade quit. */
  | { at: number; kind: "broken" | "cut-off"; from?: string };

/** What an agent did to a task with the Group Leader's commands; `by` is its tab. */
export type GroupLeaderEvent = { at: number; by?: string } & (
  | { kind: "created" }
  /** Each change in a few words. */
  | { kind: "changed"; changes: string[] }
  /** A task that was to start by itself did not. */
  | { kind: "not-started"; reason: string }
  /**
   * The task closed. `why` is what the call gave, `sentence` what became of the work in a sentence for the Owner,
   * `facts` what Crew read of its delivery, and `branch` the one that stays.
   */
  | { kind: "settled"; outcome: "done" | "dropped"; why?: string; sentence?: string; captainWords?: string; facts?: string[]; branch?: string }
);

/** The branch of a task is on main as `commit`; `head` is the version that was merged. */
type Landed = { kind: "landed"; head: string; commit: string | null; subject: string; leftOut?: (LeftOut & { back: boolean })[] };

/**
 * What a press on a card of the task's did, by the card and the revision that was pressed; `words` is what the
 * Owner said with it. `landed`: the branch is on main as `commit`, null when it had landed before. `discarded`:
 * the branch was dropped at `tip`, from which git can still bring it back for a while. `closed`: the task ended
 * with its answer read; `branch` when that stays, since it holds work that is not on main. With the number of its
 * `pullRequest`, `commit` is on GitHub's main; a drop closed it, unless it is `open`; a task that closed left it to
 * its maintainer.
 */
export type CardEvent = { at: number; cardId: string; revision: number; words?: string; pullRequest?: number; under?: undefined } & (
  /** `leftOut`: the copies of private files that were kept out of the card's version; `back` for one the Owner let land. */
  | Landed
  | { kind: "discarded"; branch: string; tip: string | null; open?: true }
  | { kind: "closed"; branch?: string }
);

/** The group's leader merged the branch, with no card, under a standing direction the Owner had approved in these words. */
export type DirectionEvent = Landed & { at: number; under: { id: string; text: string }; cardId?: undefined; revision?: undefined; words?: undefined; pullRequest?: number };

/**
 * A report, whole. `file` is its readable copy, a name in the task's folder; `head` the commit the task's branch was at
 * when it said that the work is finished.
 */
export type ReportEvent = { at: number; kind: "report"; text: string; summary?: string; file: string; head?: string; declared: Declared };

/** What a report declares beside its text, each as the crewmate wrote it. */
export type Declared = {
  /** `cardId` is the open card the Owner is to read. */
  waitingOnCaptain?: { reason: string; cardId?: string };
  checkBack?: { minutes: number; waitingFor: string };
  /** The ids of the tasks it names. */
  waitsOn?: string[];
  stop?: { why: string; until: string; owner: string };
  finished?: true;
  needsFirstmate?: string;
  result?: Record<string, unknown>;
  /** What the crewmate rated its change; one left out is not known, and never low. */
  risk?: Ratings;
};

/** A step of a crewmate's plan. */
export type PlanItem = { label: string; short: string; state: "done" | "current" | "next" | "skipped" };

/** Where the last text for a crewmate is on its way; the reason is a sentence. */
export type MessageDelivery = { status: "delivered"; at: number } | { status: "waiting"; reason: string };

export type TaskReadAnswer =
  | {
      status: "ok";
      task: TaskRecord;
      /** Absolute: the task's folder, with its brief, and its worktree when it has one. */
      folder: string;
      worktree?: string;
      crewmate?: CrewmateNow;
      queued?: string;
      held?: Held;
      history: TaskEvent[];
      /** `null` for a task nobody has started. */
      times: TaskTimes | null;
      /** `null` while nothing was sent to the crewmate. */
      delivery: MessageDelivery | null;
    }
  | { status: "newer" | "broken"; reason: string }
  | { status: "missing" }
  /** Several tasks have this key: two computers gave it at once. Their ids tell them apart. */
  | { status: "several"; ids: string[] };

export type SendRequest = Scope & { task: string; text: string };
export type SendAnswer =
  | { status: "delivered"; key: string }
  /** The text is kept and is sent as soon as it can be; the reason is a sentence. */
  | { status: "waiting"; key: string; reason: string }
  /** Nothing was kept; the words are for the agent. */
  | { status: "refused"; refusal: string }
  | Exclude<TaskReadAnswer, { status: "ok" }>;

/** The task cannot be named or read. */
export type NotRead = Exclude<TaskReadAnswer, { status: "ok" }>;

export type StopRequest = Scope & { task: string };
export type StopAnswer =
  /** `already`: no session of its crewmate's was open. */
  | { status: "stopped"; key: string; already: boolean; inFolder?: true }
  /**
   * Its session is still open; the words are for the agent. `why`: what keeps it, when there was a crewmate to stop.
   * `paused`: its turn was cut short all the same, and it is held as paused.
   */
  | { status: "refused"; refusal: string; why?: StaysWhy; paused?: true }
  | NotRead;

export type PauseRequest = Scope & { task: string };
export type PauseAnswer =
  /** `waits`: why the crewmate has not been told yet, a sentence; Crew tries again. */
  | { status: "pausing"; key: string; waits?: string }
  | { status: "paused"; key: string }
  /** Nothing was changed; the words are for whoever asked. */
  | { status: "refused"; refusal: string }
  | NotRead;

export type ContinueRequest = Scope & { task: string };
export type ContinueAnswer =
  /** `waits`: why the crewmate has not been told yet, a sentence; Crew tries again. */
  | { status: "sent-on"; key: string; waits?: string }
  | { status: "refused"; refusal: string }
  | NotRead;

/** `group`: a group's id or name, for the projects in it and in its sub-groups; every project's without it. */
export type ContinueAllRequest = { group?: string; caller?: Caller };
export type ContinueAllAnswer =
  /** The keys of those that were sent on, and why the others were not; the screen's own call sends the Group Leaders on too, as `first mate` in `left`. */
  | { status: "done"; sentOn: string[]; left: { key: string; reason: string }[] }
  | { status: "refused"; refusal: string };

/** The event that a task or its crewmate's state changed. Names whose tasks to read again, not what changed. */
export const TASKS_CHANGED = "tasks.changed";
/** `path` and `id` as in `TaskRow`. */
export type TasksChanged = { tasks: { path: string; id: string; projectId: string | null }[] };

/** `params` are the fields of the verb's call (`src/tasks/crewmateCall.ts`, `src/tasks/groupLeaderCall.ts`). */
export type CrewmateRequest = { caller: Caller; params: Record<string, unknown> };
export type CrewmateAnswer =
  /** The words are for the agent. */
  | { status: "answered"; text: string }
  /** Nothing was recorded. */
  | { status: "refused"; refusal: string }
  /** The call does not have the shape of the verb's. */
  | { status: "invalid"; message: string };
