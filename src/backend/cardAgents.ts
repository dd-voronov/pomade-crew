// The agent that wrote each card: its terminal tab, session, roster id and folder, one small file a card in
// the app's machine-local state, `card-agents/<owner>/<card-id>.json`. A tab is this Mac's own, while the
// cards folder travels with the workspace, so it is kept here and not beside the card. A card without its
// file still names its session.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths, type CardPlace, type SavedCard } from "pomade-kit/cards";
import type { AgentTabInfo } from "pomade-kit/protocol";

import type { CardAgent } from "../cards/api.ts";

export type CardAgents = {
  keep(place: CardPlace, agent: CardAgent): void;
  of(place: CardPlace): CardAgent | null;
};

export function cardAgents(state: string): CardAgents {
  const fileOf = (place: CardPlace): string => join(state, "card-agents", `${cardPaths(place).files}.json`);
  return {
    keep(place, { tabId, sessionId, agentId, cwd }) {
      const file = fileOf(place);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(`${file}.tmp`, `${JSON.stringify({ tabId, sessionId, agentId, cwd })}\n`);
      renameSync(`${file}.tmp`, file);
    },
    of(place) {
      try {
        const kept = JSON.parse(readFileSync(fileOf(place), "utf8")) as Partial<Record<keyof CardAgent, unknown>>;
        const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
        const tabId = text(kept.tabId);
        return tabId === null ? null : { tabId, sessionId: text(kept.sessionId), agentId: text(kept.agentId), cwd: text(kept.cwd) };
      } catch {
        return null;
      }
    },
  };
}

const TAB_SESSION = "tab:";

/** What a card's `session` says while Pomade knows no session of its writer: the tab stands for it. */
export const tabAsSession = (tabId: string): string => `${TAB_SESSION}${tabId}`;

/** The writer of a card this Mac kept nothing about, from the session its file names. */
export function agentInFile({ session }: SavedCard): Omit<CardAgent, "tabId"> & { tabId: string | null } {
  const tab = session.startsWith(TAB_SESSION);
  return { tabId: tab ? session.slice(TAB_SESSION.length) : null, sessionId: tab ? null : session, agentId: null, cwd: null };
}

/** Who to look for in Pomade: a session, or a tab when no session is known. */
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
