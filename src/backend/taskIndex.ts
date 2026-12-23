// The task index: a SQLite database made of the task files (`fileIndex.ts`) that answers lists. Every
// record has a row, one in a newer format or a broken one too.

import type { SQLInputValue } from "node:sqlite";

import { WORKSPACE_OWNER_ID } from "pomade-kit/cards";

import type { TaskRow } from "../tasks/api.ts";
import { ownerFolderOf, parseTaskFile, TASK_FILE, taskPlaceOf, type TaskState } from "../tasks/record.ts";
import { isEnginesTask, withoutEngines } from "./enginesFiles.ts";
import { openFileIndex, type Values } from "./fileIndex.ts";
import type { TaskFiles } from "./taskFiles.ts";

const SCHEMA = `
  CREATE TABLE tasks (
    id INTEGER PRIMARY KEY,
    path TEXT NOT NULL UNIQUE,      -- under the tasks folder: <owner>/<key>-<id>/task.json
    digest TEXT NOT NULL,
    status TEXT NOT NULL,           -- ok | newer | broken
    reason TEXT,                    -- why a newer or broken file cannot be read
    owner TEXT NOT NULL,            -- the folder its project's tasks are in
    key TEXT NOT NULL, task_id TEXT NOT NULL, -- from the folder's name, whatever the file holds
    title TEXT, goal TEXT, state TEXT, ticket TEXT,
    group_id TEXT,                  -- as the record says; empty for none, NULL when it does not say
    agent_id TEXT, tab_id TEXT, session_id TEXT, branch TEXT,
    starter_tab_id TEXT, starter_session_id TEXT,
    created_at INTEGER, updated_at INTEGER, closed_at INTEGER
  );
  CREATE INDEX tasks_owner ON tasks (owner, state);
`;

export type TaskQuery = { projectId?: string; state?: TaskState; limit?: number };

export type TaskIndex = {
  /** Reads the record at a path again. True when its row changed, appeared or went. */
  follow(path: string): boolean;
  /** Reads every record again; the paths whose rows changed. */
  followAll(): string[];
  list(query: TaskQuery): { count: number; tasks: TaskRow[] };
  /** The tasks with this key or id, in a project or in all. */
  named(name: string, projectId?: string): TaskRow[];
  close(): void;
};

/** The task's folder of a record's path. */
export const folderOfPath = (path: string): string => path.slice(0, -TASK_FILE.length - 1);

function rowOf(path: string, text: string): Values {
  const folder = folderOfPath(path);
  const place = taskPlaceOf(folder);
  const [owner = "", name = ""] = folder.split("/");
  const read = place ? parseTaskFile(text, folder) : ({ status: "broken", reason: `${folder} is not where a task goes: <project>/<key>-<id>.` } as const);
  const file = { owner, key: place?.key ?? name, task_id: place?.id ?? "" };
  if (read.status !== "ok") {
    return { ...file, status: read.status, reason: read.status === "newer" ? `It is in format ${read.format}, which a newer version of Crew writes.` : read.reason };
  }
  const { task } = read;
  return {
    ...file,
    status: "ok",
    title: task.title,
    goal: task.intent.goal,
    state: task.status,
    ticket: task.ticket ?? null,
    group_id: task.groupId === undefined ? null : (task.groupId ?? ""),
    agent_id: task.crewmate?.agentId ?? null,
    tab_id: task.crewmate?.tabId ?? null,
    session_id: task.crewmate?.sessionId ?? null,
    starter_tab_id: task.startedBy?.tabId ?? null,
    starter_session_id: task.startedBy?.sessionId ?? null,
    branch: task.branch ?? null,
    created_at: task.createdAt,
    updated_at: task.updatedAt,
    closed_at: task.closedAt ?? null,
  };
}

type StoredRow = {
  path: string;
  status: TaskRow["status"];
  reason: string;
  owner: string;
  key: string;
  task_id: string;
  title: string;
  goal: string;
  state: TaskState;
  ticket: string | null;
  group_id: string | null;
  agent_id: string | null;
  tab_id: string | null;
  session_id: string | null;
  starter_tab_id: string | null;
  starter_session_id: string | null;
  branch: string | null;
  created_at: number;
  updated_at: number;
  closed_at: number | null;
};

/** The project whose tasks an owner's folder holds; null for a folder that names none. */
export function projectIdOf(owner: string): string | null {
  const projectId = owner.startsWith("project-") ? owner.slice("project-".length) : WORKSPACE_OWNER_ID;
  return ownerFolderOf(projectId) === owner ? projectId : null;
}

function taskRowOf(row: StoredRow): TaskRow {
  const file = { path: row.path, key: row.key, id: row.task_id, projectId: projectIdOf(row.owner) };
  if (row.status !== "ok") return { ...file, status: row.status, reason: row.reason };
  return {
    ...file,
    status: "ok",
    title: row.title,
    goal: row.goal,
    state: row.state,
    ticket: row.ticket,
    ...(row.group_id !== null ? { groupId: row.group_id === "" ? null : row.group_id } : {}),
    agentId: row.agent_id,
    tabId: row.tab_id,
    sessionId: row.session_id,
    starterTabId: row.starter_tab_id,
    starterSessionId: row.starter_session_id,
    branch: row.branch,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    closedAt: row.closed_at,
  };
}

/** Opens the index at `file`, made anew from the task files but for those of the engines. */
export function openTaskIndex(file: string, files: TaskFiles): TaskIndex {
  const { db, follow, followAll, close } = openFileIndex(file, { table: "tasks", schema: SCHEMA, files: withoutEngines(files, isEnginesTask), rowOf });
  return {
    follow,
    followAll,
    list({ projectId, state, limit }) {
      const conditions: string[] = [];
      const bound: SQLInputValue[] = [];
      if (projectId !== undefined) {
        conditions.push("owner = ?");
        bound.push(ownerFolderOf(projectId));
      }
      if (state) {
        conditions.push("(state = ? OR status <> 'ok')");
        bound.push(state);
      }
      const source = `FROM tasks${conditions.length > 0 ? ` WHERE ${conditions.join(" AND ")}` : ""}`;
      const { count } = db.prepare(`SELECT count(*) AS count ${source}`).get(...bound) as { count: number };
      // What is not closed comes first, a file nobody can read with it, then the newest.
      const rows = db
        .prepare(`SELECT * ${source} ORDER BY coalesce(state, 'open') IN ('open', 'active') DESC, coalesce(closed_at, created_at) DESC, path LIMIT ?`)
        .all(...bound, limit ?? -1) as StoredRow[];
      return { count, tasks: rows.map(taskRowOf) };
    },
    named(name, projectId) {
      const rows = db.prepare("SELECT * FROM tasks WHERE key = ? OR (task_id = ? AND task_id <> '') ORDER BY path").all(name.toUpperCase(), name.toLowerCase()) as StoredRow[];
      return rows.filter(({ owner }) => projectId === undefined || owner === ownerFolderOf(projectId)).map(taskRowOf);
    },
    close,
  };
}
