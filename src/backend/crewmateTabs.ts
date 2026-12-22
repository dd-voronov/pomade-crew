// Keeps each active task's record on the tab and the session its crewmate is in now. A start knows the tab
// alone: Pomade tells the session once the agent has its first prompt.

import type { AgentTabChangedPayload, AgentTabInfo } from "pomade-kit/protocol";

import { TASK_FILE, type TaskRecord } from "../tasks/record.ts";
import type { WantedAgent } from "./cardAgents.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

type Crewmate = NonNullable<TaskRecord["crewmate"]>;

export type CrewmateTabs = {
  /** The crewmate of the task in a folder, for whoever sends it a text. */
  agentOf(task: string): WantedAgent | undefined;
  /** A tab changed; `session` says how its session did, when it did. */
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "session">): void;
  /** Reads where the crewmates are from the tabs there are. */
  followAll(tabs: readonly AgentTabInfo[]): void;
};

/** Where the crewmate is by this tab; undefined when the tab says nothing new of it. */
function movedTo(crewmate: Crewmate, { tab, session }: Pick<AgentTabChangedPayload, "tab" | "session">): Crewmate | undefined {
  const { tabId, sessionId } = tab;
  if (sessionId === null) return undefined;
  // Its session was taken up in another tab.
  if (crewmate.sessionId === sessionId) return crewmate.tabId === tabId ? undefined : { ...crewmate, tabId };
  if (crewmate.tabId !== tabId) return undefined;
  if (crewmate.sessionId === undefined) return { ...crewmate, sessionId };
  // The same agent goes on in a new session; one taken up with a resume is another conversation.
  return session && session.cause !== "resume" ? { ...crewmate, sessionId } : undefined;
}

export function crewmateTabs({ files, index, now = Date.now }: { files: TaskFiles; index: TaskIndex; now?: () => number }): CrewmateTabs {
  const recordOf = (folder: string): TaskRecord | undefined => {
    const read = files.read(folder);
    return read.status === "ok" ? read.task : undefined;
  };
  const follow = (change: Pick<AgentTabChangedPayload, "tab" | "session">): void => {
    for (const row of index.list({ state: "active" }).tasks) {
      if (row.status !== "ok" || (row.tabId !== change.tab.tabId && row.sessionId !== change.tab.sessionId)) continue;
      const task = recordOf(folderOfPath(row.path));
      const crewmate = task?.crewmate && movedTo(task.crewmate, change);
      if (!task || !crewmate) continue;
      files.put({ ...task, crewmate, updatedAt: now() });
      index.follow(`${folderOfPath(row.path)}/${TASK_FILE}`);
    }
  };
  return {
    agentOf(folder) {
      const crewmate = recordOf(folder)?.crewmate;
      return crewmate && { tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null };
    },
    tabChanged: follow,
    followAll: (tabs) => {
      for (const tab of tabs) follow({ tab });
    },
  };
}
