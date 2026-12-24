// Ends the conversation of a group's first mate, for Start fresh and for a switch of the crew's way of working: it goes
// on the shelf (`shelf.ts`), and what is kept of the first mate begins anew. The next conversation begins with the
// Owner's next message or answer; what they wrote and nobody has read by now, and the news that waits for the first
// mate to do something, are kept for it. News that only tells what was done, such as a merge, is not. Nothing of the one that
// ended reaches it.
//
// The shelf has it first, so a stop in between ends it again and changes nothing twice.

import type { AgentTabInfo } from "pomade-kit/protocol";

import type { MateState, MateStates } from "./mateState.ts";
import type { Shelf } from "./shelf.ts";

/** `tabs` are Pomade's now: a session that is being opened is known by its tab alone. */
export function endMate({ states, shelf, now }: { states: MateStates; shelf: Pick<Shelf, "put">; now: () => number }, groupId: string, tabs: readonly AgentTabInfo[]): void {
  const { session, launching, handed = [], waiting, told, answered, actedIn } = states.read(groupId);
  if (!session && !launching) return;
  const at = now();
  const opened = launching && tabs.find((tab) => tab.groupId === groupId && !launching.tabs.includes(tab.tabId));
  const { tabId, sessionId } = opened ? { tabId: opened.tabId, sessionId: opened.sessionId ?? undefined } : (session ?? {});
  if (tabId !== undefined) shelf.put([{ groupId, tabId, ...(sessionId !== undefined ? { sessionId } : {}), at }]);
  // What a launch had was read only by a conversation that has begun.
  const unread = session && session.sessionId === undefined ? handed : [];
  states.put(groupId, { waiting: [...unread, ...waiting].filter((item) => item.kind !== "news" || item.wakes), told, answered, ...(actedIn !== undefined ? { actedIn } : {}), endedAt: at } satisfies MateState);
}
