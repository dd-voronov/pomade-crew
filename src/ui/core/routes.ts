// The routes of Crew's tab: a card, the settings, or nothing chosen yet (the strip icon's own tab).

import { CARD_ROUTE_START as CARD } from "../../cards/cardRoute";

export type Route = { page: "card"; cardId: string } | { page: "settings" } | { page: "blank" };

export const SETTINGS_ROUTE = "settings";

export function parseRoute(route: string): Route {
  if (route === SETTINGS_ROUTE) return { page: "settings" };
  if (!route.startsWith(CARD) || route.length === CARD.length) return { page: "blank" };
  try {
    return { page: "card", cardId: decodeURIComponent(route.slice(CARD.length)) };
  } catch {
    return { page: "blank" };
  }
}
