// How a Group Leader's screen is arrived at from the First Mate's: by a route that may name a card.

import { cardRoute, CARD_ROUTE_START } from "../../cards/cardRoute";

/** To the group alone, without a card. */
const GROUP = "from-first-mate";

export type Arrival = { cardId?: string };

/**
 * `card/<cardId>` or `from-first-mate`, either with `/<anything>` after it: Pomade tells a frame of a route only when it is another
 * than the last, so each way there has an end of its own. Undefined for every other route, an empty one too.
 */
export function arrivalOf(route: string): Arrival | undefined {
  if (route === GROUP || route.startsWith(`${GROUP}/`)) return {};
  if (!route.startsWith(CARD_ROUTE_START)) return undefined;
  const [name = ""] = route.slice(CARD_ROUTE_START.length).split("/");
  try {
    const cardId = decodeURIComponent(name);
    return cardId === "" ? undefined : { cardId };
  } catch {
    return undefined;
  }
}

/** The route there; `end` is another each time. */
export const arrivalRoute = (end: string, cardId?: string): string => `${cardId === undefined ? GROUP : cardRoute(cardId)}/${end}`;
