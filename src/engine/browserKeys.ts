// How a crewmate's page is named to Pomade, and Pomade's word on it in the engine's words. The screens name a page the same way.

import type { BrowserFact } from "pomade-kit/protocol";

import type { EngineBrowserFact } from "./browsers.ts";

/** Before the group's id, which may start with a sign that no key may start with. */
const TASK = "task";

export const browserKey = (groupId: string, task: string): string => [TASK, groupId, task].join(":");

export function taskOfKey(key: string): { groupId: string; task: string } | undefined {
  const [kind, groupId, task, ...more] = key.split(":");
  return kind === TASK && groupId && task && more.length === 0 ? { groupId, task } : undefined;
}

const STOPS = { user: "captain", agent: "crewmate", app: "gone", idle: "idle", gone: "gone" } as const;

export function factInWords(fact: BrowserFact): EngineBrowserFact {
  const { handle, site, url } = fact;
  if (fact.state === "stopped") return { state: "stopped", ...handle, site, url, stopped: STOPS[fact.stopped], at: Date.parse(fact.at), ...(fact.quit ? { quit: true } : {}) };
  const { title, pages, page, did, control, request, offer } = fact;
  return {
    state: "open",
    ...handle,
    site,
    url,
    title,
    ...(pages ? { pages } : {}),
    ...(page === undefined ? {} : { page }),
    ...(did === undefined ? {} : { did }),
    ...(control ? { control: control === "user" ? "captain" : control } : {}),
    ...(request ? { request } : {}),
    // Pomade does not say when the Owner signed in or when it failed.
    ...(offer ? { offer: { site: offer.site, savedAt: 0, ...(offer.failed ? { failedAt: 0 } : {}) } } : {}),
  };
}
