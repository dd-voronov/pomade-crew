// Keeps the record of each task that has not closed on the tab and the session its crewmate is in now, and the
// agent that started it. A start knows the crewmate's tab alone: Pomade tells the session once the agent has its
// first prompt.

import type { AgentTabChangedPayload, AgentTabInfo } from "pomade-kit/protocol";

import { TASK_FILE, type TaskAgent, type TaskRecord } from "../tasks/record.ts";
import type { WantedAgent } from "./cardAgents.ts";
import { crewmateOf, type MemberSessions } from "./provider/memberSessions.ts";
import type { TaskFiles } from "./taskFiles.ts";
import { folderOfPath, type TaskIndex } from "./taskIndex.ts";

export type CrewmateTabs = {
  /** The crewmate of the task in a folder, for whoever sends it a text. */
  agentOf(task: string): WantedAgent | undefined;
  /** The agent that started the task, for whoever tells it what its crewmate reports. */
  starterOf(task: string): WantedAgent | undefined;
  /** A tab changed; `session` says how its session did, when it did. */
  tabChanged(change: Pick<AgentTabChangedPayload, "tab" | "session">): void;
  /** Reads where the crewmates are from the tabs there are. */
  followAll(tabs: readonly AgentTabInfo[]): void;
};

/** Where the agent is by this tab; undefined when the tab says nothing new of it. */
export function movedTo<Agent extends TaskAgent>(agent: Agent, { tab, session }: Pick<AgentTabChangedPayload, "tab" | "session">): Agent | undefined {
  const { tabId, sessionId } = tab;
  if (sessionId === null) return undefined;
  // Its session was taken up in another tab.
  if (agent.sessionId === sessionId) return agent.tabId === tabId ? undefined : { ...agent, tabId };
  if (agent.tabId !== tabId) return undefined;
  if (agent.sessionId === undefined) return { ...agent, sessionId };
  // The same agent goes on in a new session; one taken up with a resume is another conversation.
  return session && session.cause !== "resume" ? { ...agent, sessionId } : undefined;
}

export type CrewmateTabsOptions = {
  files: TaskFiles;
  index: TaskIndex;
  /** Keeps the sessions a record names no more. */
  sessions: Pick<MemberSessions, "left" | "starterLeft">;
  now?: () => number;
};

export function crewmateTabs({ files, index, sessions, now = Date.now }: CrewmateTabsOptions): CrewmateTabs {
  /** What the record is about to name no more. */
  const keep = ({ id, crewmate: before, startedBy: starter }: TaskRecord, crewmate: TaskAgent | undefined, startedBy: TaskAgent | undefined): void => {
    if (before?.sessionId !== undefined && crewmate && crewmate.sessionId !== before.sessionId) sessions.left(crewmateOf(id), before.sessionId);
    if (!starter || !startedBy || startedBy.sessionId === starter.sessionId) return;
    // A Group Leader's first session may be told late. Any other starter without one was a person's terminal: what runs there later did not start it.
    if (starter.sessionId !== undefined || starter.mateOf === undefined) sessions.starterLeft(crewmateOf(id), starter.sessionId ?? null);
  };
  const recordOf = (folder: string): TaskRecord | undefined => {
    const read = files.read(folder);
    return read.status === "ok" ? read.task : undefined;
  };
  const follow = (change: Pick<AgentTabChangedPayload, "tab" | "session">): void => {
    // An open task has a starter too when it starts by itself.
    for (const row of [...index.list({ state: "active" }).tasks, ...index.list({ state: "open" }).tasks]) {
      if (row.status !== "ok" || (![row.tabId, row.starterTabId].includes(change.tab.tabId) && ![row.sessionId, row.starterSessionId].includes(change.tab.sessionId))) continue;
      const task = recordOf(folderOfPath(row.path));
      const crewmate = task?.crewmate && movedTo(task.crewmate, change);
      const startedBy = task?.startedBy && movedTo(task.startedBy, change);
      if (!task || (!crewmate && !startedBy)) continue;
      keep(task, crewmate, startedBy);
      files.put({ ...task, ...(crewmate ? { crewmate } : {}), ...(startedBy ? { startedBy } : {}), updatedAt: now() });
      index.follow(`${folderOfPath(row.path)}/${TASK_FILE}`);
    }
  };
  const wanted = (agent: TaskAgent | undefined): WantedAgent | undefined => agent && { tabId: agent.tabId, sessionId: agent.sessionId ?? null };
  return {
    agentOf: (folder) => wanted(recordOf(folder)?.crewmate),
    starterOf: (folder) => wanted(recordOf(folder)?.startedBy),
    tabChanged: follow,
    followAll: (tabs) => {
      for (const tab of tabs) follow({ tab });
    },
  };
}
