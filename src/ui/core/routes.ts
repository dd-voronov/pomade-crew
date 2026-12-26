// The routes of Crew's tab: a card, a session, the settings, or nothing chosen yet.

import { CARD_ROUTE_START as CARD } from "../../cards/cardRoute";
import { SESSION_OF_ROUTE_START as SESSION_OF, SESSION_ROUTE_START as SESSION, type SessionKey } from "../../engine/sessionApi";

export type Route = { page: "card"; cardId: string } | { page: "session"; key: SessionKey } | { page: "session-of"; session: string } | { page: "settings" } | { page: "blank" };

export const SETTINGS_ROUTE = "settings";
/** The settings have a tab of their own, one in a project, so that they never take the place of a card. */
export const SETTINGS_TAB = { key: "settings", title: "Crew settings", route: SETTINGS_ROUTE } as const;

/** What follows the route's start, undefined when that is nothing or no name. */
function nameAfter(start: string, route: string): string | undefined {
  if (!route.startsWith(start)) return undefined;
  try {
    return decodeURIComponent(route.slice(start.length)) || undefined;
  } catch {
    return undefined;
  }
}

export function parseRoute(route: string): Route {
  if (route === SETTINGS_ROUTE) return { page: "settings" };
  const [groupId, lane, past, ...more] = nameAfter(SESSION, route)?.split("/") ?? [];
  if (groupId && lane && more.length === 0) return { page: "session", key: { groupId, lane, ...(past ? { past } : {}) } };
  const session = nameAfter(SESSION_OF, route);
  if (session !== undefined) return { page: "session-of", session };
  const cardId = nameAfter(CARD, route);
  return cardId === undefined ? { page: "blank" } : { page: "card", cardId };
}
