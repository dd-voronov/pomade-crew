// The route of a card in Crew's tab: what a notice and a row of the list open.

export const CARD_ROUTE_START = "card/";

export const cardRoute = (cardId: string): string => `${CARD_ROUTE_START}${encodeURIComponent(cardId)}`;
