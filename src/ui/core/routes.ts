// The routes of Crew's tab: a card, the settings, or nothing chosen yet (the strip icon's own tab).

import { CARD_ROUTE_START as CARD } from "../../cards/cardRoute";

export type Route = { page: "card"; cardId: string } | { page: "settings" } | { page: "blank" };

export const SETTINGS_ROUTE = "settings";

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
  return cardId === undefined ? { page: "blank" } : { page: "card", cardId };
}
