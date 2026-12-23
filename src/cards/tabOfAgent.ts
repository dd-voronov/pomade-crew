import type { AgentTabInfo } from "pomade-kit/protocol";

/** An agent by its session, and by the tab it was in while no session is known. */
export type WantedAgent = { tabId: string | null; sessionId: string | null };

const isAgentsTab = ({ tabId, sessionId }: WantedAgent, tab: AgentTabInfo): boolean => (sessionId !== null ? tab.sessionId === sessionId : tab.tabId === tabId);

/**
 * The tab an agent is in now. Its session decides, wherever it was resumed, a running tab before an ended
 * one; the tab it was in counts only while no session is known, since a tab may be on another one by now.
 */
export function tabOfAgent(agent: WantedAgent, tabs: readonly AgentTabInfo[]): AgentTabInfo | undefined {
  const found = tabs.filter((tab) => isAgentsTab(agent, tab));
  return found.find(({ state }) => state !== "exited") ?? found[0];
}
