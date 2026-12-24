// The task of a card whose crewmate is not in the crew any more: it was finished or dropped. And the tab of any crewmate.

import type { AgentTabChangedPayload } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { useCallback } from "react";

import { tabOfAgent } from "../../cards/tabOfAgent";
import { SCREEN_EVENT, type ScreenTask } from "../../tasks/onScreen";
import { useLoaded } from "../core/backend";
import { readTask } from "./crewCalls";

const EVENTS = [SCREEN_EVENT];
const never = () => false;
const movesAgent = ({ changes }: AgentTabChangedPayload): boolean => changes.some((change) => change === "opened" || change === "closed" || change === "session" || change === "state");

export type TaskThatLeft = { key: string; /** Whether it has a tab, also one whose agent does not run. */ hasTab: boolean; started: boolean };

/** The tab its crewmate is in now. The id in its record is followed only while the task is worked on, and a restart of Pomade gives another. */
export async function tabOfTask(host: HostClient, { crewmate }: Pick<ScreenTask, "crewmate">): Promise<string | undefined> {
  return crewmate?.tabId === undefined ? undefined : tabOfAgent({ tabId: crewmate.tabId, sessionId: crewmate.sessionId ?? null }, await host.agentTabs.list())?.tabId;
}

/** Undefined for no task, and until it is read. */
export function useTaskThatLeft(host: HostClient, taskId: string | undefined): TaskThatLeft | undefined {
  const load = useCallback(async (): Promise<TaskThatLeft | undefined> => {
    const read = taskId === undefined ? undefined : await readTask(host, { task: taskId });
    if (read?.status !== "ok") return undefined;
    const { task } = read;
    // A session of Crew's own is there without a tab.
    const own = task.crewmate !== undefined && task.crewmate.tabId === undefined;
    return { key: task.key, hasTab: own || (await tabOfTask(host, task)) !== undefined, started: task.crewmate !== undefined };
  }, [host, taskId]);
  const { loaded } = useLoaded(host, load, never, movesAgent, EVENTS);
  return loaded.status === "ready" ? loaded.value : undefined;
}
