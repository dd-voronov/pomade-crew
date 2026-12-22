// The task of the crewmate that makes a call: told by its tab, never by what the call says.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { Caller } from "../cards/api.ts";
import type { TaskRecord } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

/** A task and its folder. */
export type OwnTask = { folder: string; task: TaskRecord };

/**
 * The caller's own task, by the session in its tab, or by the tab while the crewmate's session is not known;
 * one at work before one that has closed. `broken` names a task whose file cannot be read.
 */
export function taskOfCaller(files: TaskFiles, index: TaskIndex, { tabId }: Caller, tabs: readonly AgentTabInfo[]): OwnTask | { broken: string } | undefined {
  const session = tabs.find((tab) => tab.tabId === tabId)?.sessionId ?? null;
  const own = index.list({}).tasks.filter(
    (row) => row.status === "ok" && ((session !== null && row.sessionId === session) || (row.tabId === tabId && (session === null || row.sessionId === null))),
  );
  const row = own.find((each) => each.status === "ok" && each.state === "active") ?? own[0];
  if (!row) return undefined;
  const folder = folderOfPath(row.path);
  const read = files.read(folder);
  return read.status === "ok" ? { folder, task: read.task } : { broken: row.key };
}
