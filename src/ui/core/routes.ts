// The routes of Crew's tab: a card, the settings, the screen of a group's first mate, or nothing chosen yet (the
// strip icon's own tab).

import { CARD_ROUTE_START as CARD } from "../../cards/cardRoute";

export type Route = { page: "card"; cardId: string } | { page: "settings" } | { page: "mate"; groupId: string } | { page: "blank" };

export const SETTINGS_ROUTE = "settings";

const MATE = "mate/";
export const mateRoute = (groupId: string): string => `${MATE}${encodeURIComponent(groupId)}`;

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
  const cardId = nameAfter(CARD, route);
  if (cardId !== undefined) return { page: "card", cardId };
  const groupId = nameAfter(MATE, route);
  return groupId === undefined ? { page: "blank" } : { page: "mate", groupId };
}
