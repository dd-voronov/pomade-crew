// Ends a crewmate: its session is ended and its tab closed, through Pomade's `agentTabs.close`. That never ends an
// agent on a turn, one that waits for the Owner or one whose input box holds their unsent text, and never closes a
// tab Crew did not open: then the crewmate stays, and the answer says why.

import type { AgentTabInfo } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { StaysWhy } from "../tasks/deliveryWords.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import { tabOfAgent } from "./cardAgents.ts";
import type { CrewmateTabs } from "./crewmateTabs.ts";
import type { CrewmateTurns } from "./crewmateTurns.ts";

export type Ended =
  /** `already`: no tab held it. */
  | { ended: true; already: boolean }
  | { ended: false; why: StaysWhy; tabTitle: string };

export type EndCrewmate = (task: TaskRecord) => Promise<Ended>;

export type EndCrewmateOptions = {
  /** Pomade's agent tabs; undefined while Pomade is away. */
  agentTabs: () => Pick<HostClient["agentTabs"], "list" | "close"> | undefined;
  crewmates: Pick<CrewmateTabs, "followAll">;
  turns: Pick<CrewmateTurns, "ending">;
  /** The tabs Crew closes itself: their agents' ends are no news. */
  closing: Set<string>;
  say: (words: string) => void;
};

export function endCrewmate({ agentTabs, crewmates, turns, closing, say }: EndCrewmateOptions): EndCrewmate {
  const close = async (task: TaskRecord): Promise<Ended> => {
    const pomade = agentTabs();
    if (!pomade) return { ended: false, why: "no-pomade", tabTitle: "" };
    let tab: AgentTabInfo | undefined;
    try {
      const tabs = await pomade.list();
      // Its session is what brings it back, so it is on the record before the tab goes.
      crewmates.followAll(tabs);
      const { tabId, sessionId } = task.crewmate ?? { tabId: null };
      tab = tabOfAgent({ tabId, sessionId: sessionId ?? null }, tabs);
      if (!tab) return { ended: true, already: true };
      closing.add(tab.tabId);
      const closed = await pomade.close(tab.tabId);
      if (!closed.closed) closing.delete(tab.tabId);
      if (closed.closed || closed.reason === "unknown-tab") return { ended: true, already: !closed.closed };
      return { ended: false, why: closed.reason, tabTitle: tab.title };
    } catch (error) {
      if (tab) closing.delete(tab.tabId);
      const why = !(error instanceof HostError) ? "no-pomade" : error.code === "not-ready" ? "not-ready" : "failed";
      say(`the crewmate of ${task.key} was not ended: ${String(error)}`);
      return { ended: false, why, tabTitle: tab?.title ?? "" };
    }
  };
  return async (task) => {
    let made: Ended | undefined;
    await turns.ending(taskFolderOf(task), async () => {
      made = await close(task);
      return made.ended;
    });
    return made ?? { ended: false, why: "failed", tabTitle: "" };
  };
}
