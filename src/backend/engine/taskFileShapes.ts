// The files of a task of an engine's, in the shape Crew has for tasks (`src/tasks/record.ts`): the record, what
// happened, and the brief. Made from the engine's saved record alone, so the same task always gives the same files.

import { isAbsolute, relative } from "node:path";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";

import type { EngineTaskRecord } from "../../engine/contract.ts";
import type { Declared, PlanItem, TaskEvent } from "../../tasks/api.ts";
import { TASK_FILE, TASK_FORMAT, taskFileText, taskFolderOf, type TaskRecord } from "../../tasks/record.ts";
import { AGENT_FOLDER_NAME } from "./agentFolder.ts";
import { GROUP_LEADER } from "./cardShapes.ts";

/** What a task's folder holds, by the files' names. */
export type FilesOfTask = { folder: string; texts: Record<string, string> };
export type TaskOf = {
  /** The workspace's folder: a path in it is written from there. */
  workspace: string;
  groupId: string;
  /** Pomade's id of the engine's project. */
  projectOf: (repoId: string) => string | undefined;
};

export const HISTORY_FILE = "history.jsonl";
export const BRIEF_FILE = "brief.md";

type Event = EngineTaskRecord["events"][number];

const textOf = (value: unknown): string | undefined => (typeof value === "string" && value !== "" ? value : undefined);

/** Of what the engine keeps with a report, the parts a report of Crew's has. */
function declaredOf(data: Record<string, unknown>, at: number): Declared {
  const { finished, needsFirstmate, waitingOnCaptain, checkBack, result } = data;
  const { reason, cardId } = (waitingOnCaptain ?? {}) as { reason?: unknown; cardId?: unknown };
  const { until, waitingFor } = (checkBack ?? {}) as { until?: unknown; waitingFor?: unknown };
  const why = textOf(reason);
  const card = textOf(cardId);
  const needs = textOf(needsFirstmate);
  return {
    ...(finished === true ? { finished } : {}),
    ...(needs === undefined ? {} : { needsFirstmate: needs }),
    ...(why === undefined ? {} : { waitingOnCaptain: { reason: why, ...(card === undefined ? {} : { cardId: card }) } }),
    ...(typeof until === "number" ? { checkBack: { minutes: Math.max(0, Math.round((until - at) / 60_000)), waitingFor: textOf(waitingFor) ?? "" } } : {}),
    ...(typeof result === "object" && result !== null ? { result: result as Record<string, unknown> } : {}),
  };
}

/** A line of the history. A step the engine alone knows is a change in its own words; one without words is left out. */
function eventOf({ at, actor, kind, text, data }: Event): Record<string, unknown> & Pick<TaskEvent, "at" | "kind"> | undefined {
  const by = actor === "firstmate" ? GROUP_LEADER : undefined;
  const from = by === undefined ? {} : { from: by };
  switch (kind) {
    case "created":
      return { at, kind: "created", ...(by === undefined ? {} : { by }) };
    case "dispatched": {
      const branch = textOf(data?.branch);
      return { at, kind: "started", agentId: AGENT_FOLDER_NAME, tabId: "", ...(branch === undefined ? {} : { branch }) };
    }
    case "steered":
      return { at, kind: "message", text, ...(actor === "captain" ? {} : { from: by ?? actor }) };
    case "report": {
      const summary = textOf(data?.summary);
      return { at, kind: "report", text, ...(summary === undefined ? {} : { summary }), declared: declaredOf(data ?? {}, at) };
    }
    case "progress":
      return { at, kind: "progress", text, ...(Array.isArray(data?.plan) ? { plan: data.plan as PlanItem[] } : {}) };
    case "interrupted":
      return { at, kind: "stopped", ...(actor === "captain" ? { by: "captain" } : from) };
    default: {
      const closes = data?.status === "done" || data?.status === "dropped" ? data.status : undefined;
      if (closes) return { at, kind: "settled", outcome: closes, sentence: text, ...(by === undefined ? {} : { by }) };
      return text.trim() === "" ? undefined : { at, kind: "changed", changes: [text], ...(by === undefined ? {} : { by }) };
    }
  }
}

function recordOf(task: EngineTaskRecord, { workspace, groupId, projectOf }: TaskOf): TaskRecord {
  const { id, key, seq, title, shortTitle, goal, userWords, constraints, deliveryNote, project, status, startsByItself, level, model, effort, rigor, delivery, repoDir, worktreeDir, branch, testPath, pullRequest, createdAt, updatedAt, startedAt, closedAt, waitsOn, relatedTo, discoveredFrom, replacedBy, sessions } = task;
  const inWorkspace = (path: string): string => {
    const from = relative(workspace, path);
    return from.startsWith("..") || isAbsolute(from) ? path : from;
  };
  const sessionId = sessions.at(-1);
  const record: { [Field in keyof TaskRecord]: TaskRecord[Field] | undefined } = {
    format: TASK_FORMAT,
    id,
    key,
    seq,
    projectId: (project === undefined ? undefined : projectOf(project)) ?? WORKSPACE_OWNER_ID,
    groupId,
    own: true,
    title,
    shortTitle,
    intent: { goal, userWords, ...(constraints ? { constraints: constraints as NonNullable<TaskRecord["intent"]["constraints"]> } : {}), ...(deliveryNote === undefined ? {} : { deliveryNote }) },
    rigor,
    level,
    // As `claude --model` takes it, without the provider the engine puts before it.
    model: model?.slice(model.indexOf("/") + 1),
    effort,
    delivery: delivery === "local-only" ? delivery : "direct-pr",
    status,
    repoDir: repoDir === undefined ? undefined : inWorkspace(repoDir),
    worktreeDir: worktreeDir === undefined ? undefined : inWorkspace(worktreeDir),
    branch,
    crewmate: startedAt === undefined ? undefined : { agentId: AGENT_FOLDER_NAME, tabId: "", ...(sessionId === undefined ? {} : { sessionId }) },
    waitsOn: waitsOn.length > 0 ? waitsOn : undefined,
    startPolicy: startsByItself ? "when-ready" : undefined,
    discoveredFrom,
    relatedTo: relatedTo.length > 0 ? relatedTo : undefined,
    replacedBy,
    testPath,
    pullRequest,
    createdAt,
    updatedAt,
    startedAt,
    closedAt,
  };
  // What is undefined has no line in the file.
  return record as TaskRecord;
}

export function filesOfTask(task: EngineTaskRecord, of: TaskOf): FilesOfTask {
  const record = recordOf(task, of);
  return {
    folder: taskFolderOf(record),
    texts: {
      [TASK_FILE]: taskFileText(record),
      [HISTORY_FILE]: task.events.flatMap((event) => eventOf(event) ?? []).map((event) => `${JSON.stringify(event)}\n`).join(""),
      ...(task.prompt === "" ? {} : { [BRIEF_FILE]: task.prompt }),
    },
  };
}
