// A task's record: the file `task.json` in the task's folder, one crewmate's piece of work. The fields are
// Infinitary's (upstream `src/core/storage/taskRecordTypes.ts`), those Crew has something behind, with a
// format number. A field this version does not know is kept when the file is written again, so a later one
// may add fields within the format; the number rises when a field's meaning changes.

import { cardOwnerFolder, type CardOwner, WORKSPACE_OWNER_ID } from "pomade-kit/cards";

import type { PullRequestName } from "../cards/api.ts";
import { type JsonSchema, shapeProblem } from "../cards/callShape.ts";
import type { SpawnIntent } from "../process/ported/core/orchestrator/intentBrief.ts";
import { type Level, LEVELS } from "./models.ts";

export const TASK_FORMAT = 1;

/** `open`: recorded, and nobody has started it. `active`: it has a crewmate. The others are closed. */
export const TASK_STATES = ["open", "active", "done", "dropped"] as const;
export type TaskState = (typeof TASK_STATES)[number];

export const RIGORS = ["quick", "standard", "reviewed"] as const;
export type TaskRigor = (typeof RIGORS)[number];

/** How a project's finished work is delivered (`.crew/settings.json`). */
export const DELIVERIES = ["local-only", "direct-pr"] as const;
export type TaskDelivery = (typeof DELIVERIES)[number];

/** An agent in one of Pomade's tabs; no session while Pomade knows none. */
export type TaskAgent = {
  tabId: string;
  sessionId?: string;
  /** With an agent that started a task: the group whose Group Leader it was. */
  mateOf?: string;
};

/** A file kept out of a merge card's version: where it is in the branch, what it holds, and the private file it is a copy of. */
export type LeftOut = {
  path: string;
  hash: string;
  /** Relative to the workspace when it is in it. */
  original: string;
  /** Whether the two hold the very same, or nearly. */
  same: boolean;
  /** The file's mode in git. */
  mode: string;
};

/** What a merge card of the task's offers: the version it shows, which alone its Merge lands, and the message it lands with. */
export type MergeOffer = {
  cardId: string;
  /** The branch's commit the card shows. */
  head: string;
  /** What follows for the task. */
  after: "close" | "continue";
  subject: string;
  body: string;
  /** The commit the pull request shows for this version, when the work lands through one. */
  pushed?: string;
  /** The commit whose files were looked at before the card went up, and those that were kept out. */
  lookedAt?: string;
  leftOut?: LeftOut[];
  /** The card has no Merge while the branch is not what it shows; `current` is the commit the branch is at. */
  held?: { why: "committed" | "uncommitted" | "gone"; current?: string };
};

export type TaskRecord = {
  format: typeof TASK_FORMAT;
  id: string;
  /** The project's key and the task's number in it: `QUIZ-3`. */
  key: string;
  seq: number;
  projectId: string;
  /**
   * The top-level group whose work it is: the one its project was in when the work was started, wherever the project
   * goes later; null for none. Work nobody has started is that of the group its project is in now, and has here the one
   * of its filing.
   */
  groupId?: string | null;
  /** A task of the crew's own sessions: its engine's database is the truth, and the file is written from it, in a folder apart from the tasks of the crew in Pomade's terminals. */
  own?: true;
  title: string;
  /** Its name in three words at most. */
  shortTitle?: string;
  /** What was asked: the goal, the user's words as given, the constraints, the delivery note. */
  intent: SpawnIntent;
  /** The Owner's ticket the task serves, as its author named it. */
  ticket?: string;
  rigor: TaskRigor;
  /** How hard the work is, and what its crewmate was started on for that; an agent on its own model has neither. */
  level?: Level;
  model?: string;
  effort?: string;
  delivery: TaskDelivery;
  status: TaskState;
  /** The project's main folder and the task's worktree, relative to the workspace. */
  repoDir?: string;
  worktreeDir?: string;
  branch?: string;
  /** Its crewmate works in `repoDir` itself, a project without git: there is no worktree, no branch and nothing to merge. */
  inFolder?: true;
  crewmate?: TaskAgent & { agentId: string };
  /** The agent that started it, or had it start by itself. */
  startedBy?: TaskAgent;
  /** The ids of the tasks it waits on: it goes on once each has closed. */
  waitsOn?: string[];
  /** How an `open` task starts: by itself once what it waits on is done. Without it, only when an agent starts it. */
  startPolicy?: "when-ready";
  /** The id of the task it was found in. */
  discoveredFrom?: string;
  /** The ids of tasks it has to do with; neither waits on the other. */
  relatedTo?: string[];
  /** The id of the task that does its work in its place. */
  replacedBy?: string;
  /** The failing test it is about, by which a second filing of it is told. */
  testPath?: string;
  /** The JSON Schema the result of its crewmate's report must fit. */
  resultSchema?: Record<string, unknown>;
  /** Where its work is on GitHub, when it is delivered as a pull request. */
  pullRequest?: PullRequestName;
  /** One for each open merge card of its crewmate's. */
  offers?: MergeOffer[];
  /** Every file Crew took out of the branch since its last landing. */
  leftOut?: LeftOut[];
  /** The versions of files the Owner let land though they are copies of private ones: these are not asked about again. */
  putBack?: { path: string; hash: string }[];
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  closedAt?: number;
};

const text: JsonSchema = { type: "string" };
const whole: JsonSchema = { type: "integer" };
const LEFT_OUT: JsonSchema = {
  type: "array",
  items: { type: "object", additionalProperties: true, required: ["path", "hash", "original", "same", "mode"], properties: { path: text, hash: text, original: text, same: { type: "boolean" }, mode: text } },
};
const AGENT = { tabId: text, sessionId: text };

/** Every object takes fields this version does not know. */
const SHAPE: JsonSchema = {
  type: "object",
  additionalProperties: true,
  required: ["id", "key", "seq", "projectId", "title", "intent", "rigor", "delivery", "status", "createdAt", "updatedAt"],
  properties: {
    id: text,
    key: text,
    seq: whole,
    projectId: text,
    groupId: { anyOf: [text, { const: null }] },
    own: { const: true },
    title: text,
    shortTitle: text,
    intent: {
      type: "object",
      additionalProperties: true,
      required: ["goal", "userWords"],
      properties: {
        goal: text,
        userWords: text,
        constraints: { type: "array", items: { type: "object", additionalProperties: true, required: ["kind"], properties: { kind: text, text } } },
        deliveryNote: text,
      },
    },
    ticket: text,
    rigor: { type: "string", enum: RIGORS },
    level: { type: "string", enum: LEVELS },
    model: text,
    effort: text,
    delivery: { type: "string", enum: DELIVERIES },
    status: { type: "string", enum: TASK_STATES },
    repoDir: text,
    worktreeDir: text,
    branch: text,
    inFolder: { const: true },
    crewmate: { type: "object", additionalProperties: true, required: ["agentId", "tabId"], properties: { agentId: text, ...AGENT } },
    startedBy: { type: "object", additionalProperties: true, required: ["tabId"], properties: AGENT },
    waitsOn: { type: "array", items: text },
    startPolicy: { type: "string", enum: ["when-ready"] },
    discoveredFrom: text,
    relatedTo: { type: "array", items: text },
    replacedBy: text,
    testPath: text,
    resultSchema: { type: "object", additionalProperties: true },
    pullRequest: { type: "object", additionalProperties: true, required: ["number", "url"], properties: { number: whole, url: text } },
    offers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: true,
        required: ["cardId", "head", "after", "subject", "body"],
        properties: {
          cardId: text,
          head: text,
          after: { type: "string", enum: ["close", "continue"] },
          subject: text,
          body: text,
          pushed: text,
          lookedAt: text,
          leftOut: LEFT_OUT,
          held: { type: "object", additionalProperties: true, required: ["why"], properties: { why: { type: "string", enum: ["committed", "uncommitted", "gone"] }, current: text } },
        },
      },
    },
    leftOut: LEFT_OUT,
    putBack: { type: "array", items: { type: "object", additionalProperties: true, required: ["path", "hash"], properties: { path: text, hash: text } } },
    createdAt: whole,
    updatedAt: whole,
    startedAt: whole,
    closedAt: whole,
  },
};

export type ReadTask = { status: "ok"; task: TaskRecord } | { status: "newer"; format: number } | { status: "broken"; reason: string };

/** A task's folder under the tasks folder, `<owner>/<key>-<id>`, taken apart. */
export type TaskPlace = { folder: string; owner: string; key: string; id: string; prefix: string; seq: number };

export const TASK_FILE = "task.json";

/** The folder a project's tasks are in, named as its cards' is. */
export const ownerFolderOf = (projectId: string): string => {
  const owner: CardOwner = projectId === WORKSPACE_OWNER_ID ? { kind: "workspace", id: WORKSPACE_OWNER_ID } : { kind: "project", id: projectId };
  return cardOwnerFolder(owner);
};

/** The id is in the name because two computers of one workspace may give the same number at once. */
export const taskFolderOf = ({ projectId, key, id }: Pick<TaskRecord, "projectId" | "key" | "id">): string => `${ownerFolderOf(projectId)}/${key}-${id}`;

export function taskPlaceOf(folder: string): TaskPlace | undefined {
  const [, owner, prefix, seq, id] = /^([^/]+)\/([A-Z0-9]{2,4})-([1-9]\d*)-([0-9a-f]{8})$/.exec(folder) ?? [];
  if (owner === undefined || prefix === undefined || seq === undefined || id === undefined) return undefined;
  return { folder, owner, key: `${prefix}-${seq}`, id, prefix, seq: Number(seq) };
}

/** A task file's content, checked, and that it is the task its folder names. */
export function parseTaskFile(content: string, folder: string): ReadTask {
  const broken = (reason: string): ReadTask => ({ status: "broken", reason });
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return broken("It is not JSON.");
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return broken("It is not a JSON object.");
  const { format } = raw as { format?: unknown };
  if (typeof format !== "number" || !Number.isInteger(format) || format < 1) return broken("It names no format.");
  if (format > TASK_FORMAT) return { status: "newer", format };
  const problem = shapeProblem(SHAPE, raw);
  if (problem) return broken(`Its field ${problem}.`);
  const task = raw as TaskRecord;
  return folder === taskFolderOf(task) ? { status: "ok", task } : broken(`It is the task ${task.key} (${task.id}) of ${task.projectId}, and its folder names another.`);
}

export const taskFileText = (task: TaskRecord): string => `${JSON.stringify(task, null, 2)}\n`;
