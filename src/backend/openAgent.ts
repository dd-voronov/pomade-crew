// "Open agent": brings the terminal of the agent that wrote a card to the front, or resumes its session in
// a new tab, a crewmate's as Continue does (`bringBack.ts`). What it would do is decided from Pomade's tabs, so the button can say beforehand that there is
// nowhere to go.

import { isAbsolute, relative } from "node:path";

import type { CardOwner } from "pomade-kit/cards";
import type { AgentTabInfo, AgentTabsResumeParams } from "pomade-kit/protocol";
import { type HostClient, HostError } from "pomade-kit/sdk";

import type { OpenAgentAnswer } from "../cards/api.ts";
import type { TaskRecord } from "../tasks/record.ts";
import type { BringBack } from "./bringBack.ts";
import { tabOfAgent, type WantedAgent } from "./cardAgents.ts";

export type AgentWay = { to: "tab"; tabId: string; /** In the middle of a turn. */ works: boolean } | { to: "session"; resume: AgentTabsResumeParams } | { to: "crewmate"; task: TaskRecord } | { to: "nowhere"; reason: string };

/** The writer as far as it is known; a card from another Mac names its session alone. */
export type KnownAgent = WantedAgent & { agentId: string | null; cwd: string | null; /** The task it is the crewmate of. */ task?: TaskRecord };

/** `workspace` is the real path of the workspace's folder, as an agent's folder is given. */
export function wayToAgent(agent: KnownAgent | undefined, tabs: readonly AgentTabInfo[], { workspace, owner }: { workspace: string; owner: CardOwner }): AgentWay {
  if (!agent) return { to: "nowhere", reason: "Crew does not know which agent wrote this card." };
  const tab = tabOfAgent(agent, tabs);
  if (tab) return { to: "tab", tabId: tab.tabId, works: tab.state === "working" };
  if (owner.kind === "group") return { to: "nowhere", reason: "The group's first mate wrote this card. Its terminal opens on its own screen." };
  const { agentId, sessionId, cwd, task } = agent;
  if (sessionId === null) return { to: "nowhere", reason: "The agent's tab is closed, and Crew does not know its session." };
  if (agentId === null) return { to: "nowhere", reason: "The agent's session is not open in any tab, and this Mac does not know which agent to resume it with." };
  if (task?.status === "active") return { to: "crewmate", task };
  const folder = cwd === null ? undefined : relative(workspace, cwd);
  if (folder !== undefined && (folder.startsWith("..") || isAbsolute(folder))) {
    return { to: "nowhere", reason: "The agent's session is not open in any tab, and its folder is outside the workspace, where Pomade cannot resume it." };
  }
  return {
    to: "session",
    resume: { agentId, sessionId, projectId: owner.id, ...(folder !== undefined ? { cwd: folder } : {}), ...(task ? { crewmate: true } : {}) },
  };
}

export async function goToAgent(way: AgentWay, pomade: Pick<HostClient["agentTabs"], "focus" | "resume">, bringBack: BringBack): Promise<OpenAgentAnswer> {
  try {
    switch (way.to) {
      case "nowhere":
        return { status: "unavailable", reason: way.reason };
      case "tab":
        await pomade.focus(way.tabId);
        return { status: "opened", tabId: way.tabId };
      case "crewmate": {
        const back = await bringBack(way.task);
        if (!back.ok) return { status: "unavailable", reason: back.reason };
        await pomade.focus(back.tabId);
        return { status: "opened", tabId: back.tabId };
      }
      case "session":
        return { status: "opened", tabId: (await pomade.resume(way.resume)).tabId };
    }
  } catch (error) {
    if (!(error instanceof HostError)) throw error;
    if (error.code !== "not-found") return { status: "unavailable", reason: `Pomade could not open the agent: ${error.message}` };
    return { status: "unavailable", reason: way.to !== "session" ? "The agent's tab was closed just now." : "Pomade could not resume the agent's session: the session, its agent or its folder is gone." };
  }
}
