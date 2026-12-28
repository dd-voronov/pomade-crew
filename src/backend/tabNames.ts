// The titles of the crew's tabs, "QUIZ-1 Add a timer" and "Group Leader · Study". The Agents app takes a session's name as
// its tab's title and marks the tab of a session without one unnamed, so Crew names the session itself. That takes a
// session its app knows of, which a new one is a moment after its first prompt: the mark on the tab says that it does.
// Without that app, or when it refuses, the tab gets its title alone.

import type { AgentTabInfo } from "pomade-kit/protocol";
import type { HostClient } from "pomade-kit/sdk";

import { AGENTS_APP } from "../tasks/projectRoster.ts";
import type { TaskRecord } from "../tasks/record.ts";

const RENAME = "sessions.rename";
/** The most Pomade takes for a title, and the Agents app for a name. */
const TITLE_MAX = 200;

const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
/** One line Pomade and the Agents app take, not cut between the halves of a letter. */
export const fitting = (title: string): string => title.replace(/\s+/g, " ").trim().slice(0, TITLE_MAX).replace(/[\uD800-\uDBFF]$/, "");

export const crewmateTitle = ({ key, title }: Pick<TaskRecord, "key" | "title">): string => fitting(`${key} ${title}`);
export const mateTitle = (group: string): string => fitting(`Group Leader · ${group}`);
/** A title as Crew gives it now: a tab may stay open with one that says "First mate". */
const inNowsWords = (title: string): string => title.replace(/^First mate · /, "Group Leader · ");

export type NamingHost = { agentTabs: Pick<HostClient["agentTabs"], "setTitle"> };
type SessionHost = NamingHost & Pick<HostClient, "apps">;

/** Puts the title on a tab. A tab without it is no reason to stop. */
export const nameTab = ({ agentTabs }: NamingHost, tabId: string, title: string, say: (words: string) => void): Promise<void> =>
  agentTabs.setTitle(tabId, title).then(
    () => undefined,
    (error: unknown) => say(`the tab of "${title}" was not named: ${wordsOf(error)}`),
  );

/** Names the session in a tab, which gives the tab its title. */
export async function nameSession(pomade: SessionHost, { tabId, sessionId }: { tabId: string; sessionId?: string | null | undefined }, title: string, say: (words: string) => void): Promise<void> {
  if (sessionId != null) {
    try {
      await pomade.apps.call(AGENTS_APP, RENAME, { id: sessionId, name: title });
      return;
    } catch (error) {
      say(`the session of "${title}" was not named, only its tab: ${wordsOf(error)}`);
    }
  }
  await nameTab(pomade, tabId, title, say);
}

export type TabNames = {
  /** A tab as it is now: one of the crew's that was marked unnamed gets its name, unless its title before was not Crew's. */
  seen(tab: AgentTabInfo): void;
};

/** `titleOf` gives the title of a tab with a session of the crew's, undefined for any other tab. */
export function tabNames({ host, titleOf, say }: { host: () => SessionHost | undefined; titleOf: (tab: AgentTabInfo) => string | undefined | Promise<string | undefined>; say: (words: string) => void }): TabNames {
  /** The sessions that were named. Each is once: a name that was taken away again stays so. */
  const named = new Set<string>();
  /** The last title given to a tab, by whomever; Pomade's own for an agent is none. */
  const titles = new Map<string, string>();
  /** The titles that were Crew's when they were seen: a task and a group may be renamed since. */
  const crews = new Set<string>();
  const name = async (tab: AgentTabInfo, sessionId: string): Promise<void> => {
    const title = await titleOf(tab);
    const pomade = host();
    if (title === undefined || !pomade || named.has(sessionId)) return;
    named.add(sessionId);
    const before = titles.get(tab.tabId);
    // The Owner had named the tab: `/clear` is no word that Crew's name is wanted again.
    if (before !== undefined && before !== title && !crews.has(before)) return;
    await nameSession(pomade, tab, title, say);
  };
  return {
    seen(tab) {
      const { tabId, title: shown, titleSource, unnamed, sessionId } = tab;
      if (!unnamed && titleSource !== "default" && titles.get(tabId) !== shown) {
        titles.set(tabId, shown);
        Promise.resolve(titleOf(tab)).then(
          (title) => void (title === inNowsWords(shown) && crews.add(shown)),
          (error: unknown) => say(`the title of the tab ${tabId} was not told: ${wordsOf(error)}`),
        );
      }
      if (!unnamed || sessionId === null || named.has(sessionId)) return;
      name(tab, sessionId).catch((error: unknown) => say(`the tab ${tabId} was not named again: ${wordsOf(error)}`));
    },
  };
}
