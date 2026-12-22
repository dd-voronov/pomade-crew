// The task of a card whose crewmate is not in the crew any more: it was finished or dropped.

import type { AgentTabChangedPayload } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";
import { useCallback } from "react";

import { SCREEN_EVENT } from "../../tasks/onScreen";
import { useLoaded } from "../core/backend";
import { readTask } from "./crewCalls";

const EVENTS = [SCREEN_EVENT];
const never = () => false;
const movesAgent = ({ changes }: AgentTabChangedPayload): boolean => changes.some((change) => change === "opened" || change === "closed" || change === "session" || change === "state");

export type TaskThatLeft = { key: string; /** Whether its session is open in a tab. */ isOpen: boolean };

/** Undefined for no task, and until it is read. */
export function useTaskThatLeft(host: HostClient, taskId: string | undefined): TaskThatLeft | undefined {
  const load = useCallback(async (): Promise<TaskThatLeft | undefined> => {
    const read = taskId === undefined ? undefined : await readTask(host, { task: taskId });
    if (read?.status !== "ok") return undefined;
    const { key, crewmate } = read.task;
    const tabs = crewmate ? await host.agentTabs.list() : [];
    return { key, isOpen: tabs.some(({ tabId, state }) => tabId === crewmate?.tabId && state !== "exited") };
  }, [host, taskId]);
  const { loaded } = useLoaded(host, load, never, movesAgent, EVENTS);
  return loaded.status === "ready" ? loaded.value : undefined;
}
