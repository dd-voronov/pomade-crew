// A crewmate's page as the Owner meets it: the line on its task, what opens it, and their press on a card that asks for
// help. Nothing is drawn here. Only a frame may take a page or let a sign-in be used, so such a press goes to Pomade first and
// reaches the engine only when that browser is gone, which its crewmate then hears.

import type { BrowserFact, BrowserHandle, PopupItem } from "pomade-kit/protocol";
import type { Card } from "pomade-kit/cards";
import type { HostClient } from "pomade-kit/sdk";

import type { CardWebPage } from "../../cards/api";
import { browserKey } from "../../engine/browserKeys";

/** Whose page it is: a task of a group's engine. */
export type TaskPage = { groupId: string; task: string };

type Pomade = { browsers: Pick<HostClient["browsers"], "get" | "take" | "useSignIn"> };

const STOPPED = { user: "you stopped it", agent: "closed", app: "stopped with the crewmate", idle: "stopped, unused", gone: "gone" } as const;

/** The line on the task: which page is open, and who has it when the crewmate doesn't. */
export function pageLine(fact: BrowserFact): string {
  if (fact.state === "stopped") return `${fact.site} · ${fact.quit ? "stopped when Pomade quit" : STOPPED[fact.stopped]}`;
  const { site, control, did } = fact;
  const now = control === "waiting" ? "waits for you" : control ? "you have it" : did;
  return now ? `${site} · ${now}` : site;
}

/** The line on a card for the page it was put up with, by what its task has now: `null` for none, undefined while that is not read. */
export function cardPageLine({ handle }: Extract<CardWebPage, { of: "task" }>, fact: BrowserFact | null | undefined): string {
  if (fact === undefined) return "";
  return fact && isOf(fact, handle) ? pageLine(fact) : "This card’s page has stopped";
}

const isOf = (fact: BrowserFact, { session, generation }: BrowserHandle): boolean => fact.handle.session === session && fact.handle.generation === generation;

/** Which press of the Owner's on the page a card's button is; undefined for a button that is none. */
export function pageButton({ effect }: Pick<Card["actions"][number], "effect">): PagePress["button"] | undefined {
  return effect?.kind === "open" && effect.target === "browser" ? (effect.savedSignIn ? "signIn" : "take") : undefined;
}

/** What `popups.open` shows of it; `tabs.openBrowser` takes the same key. */
export const pageItem = ({ groupId, task }: TaskPage): Extract<PopupItem, { kind: "browser" }> => ({ kind: "browser", key: browserKey(groupId, task) });

export type PagePress = {
  page: TaskPage;
  /** The browser the card names, from its attachment. */
  handle: BrowserHandle;
  /** `signIn`: the button with the sign-in kept in Pomade. */
  button: "take" | "signIn";
  /** Presses the card's action in the engine. */
  act: () => Promise<unknown>;
};

/** `shown`: Pomade has it now, and the card goes when the Owner gives the page back. `told`: the browser was gone, and the crewmate knows. Else why nothing happened. */
export type PagePressed = { done: "shown" | "told" } | { done: "refused"; words: string };

/** Call it from nothing but the Owner's press on a button that Crew draws, never from a card's body. */
export async function pressPage(host: Pomade, { page, handle, button, act }: PagePress): Promise<PagePressed> {
  const key = browserKey(page.groupId, page.task);
  const gone = async (): Promise<PagePressed> => {
    await act();
    return { done: "told" };
  };
  if (button === "take") return (await host.browsers.take(key, handle)).taken ? { done: "shown" } : gone();
  const fact = await host.browsers.get(key);
  const site = fact?.state === "open" ? fact.offer?.site : undefined;
  if (fact?.state !== "open" || !isOf(fact, handle)) return gone();
  if (site === undefined) return { done: "refused", words: "Pomade keeps no sign-in for this page any more." };
  const used = await host.browsers.useSignIn({ key, handle, site });
  if (used.used) return { done: "shown" };
  return used.reason === "stopped" || used.reason === "quit" ? gone() : { done: "refused", words: used.text };
}
