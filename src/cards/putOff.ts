// A "Not until…" button: its press answers the card, and Crew raises the same card again at the time the
// button names. The card's file says all of it, so nothing else has to be kept. It runs in the browser too.

import type { SavedCard } from "pomade-kit/cards";

/** When an answered card comes back; undefined unless the button pressed on it puts it off. */
export function comesBackAt(saved: SavedCard): number | undefined {
  if (saved.state !== "answered") return undefined;
  const until = saved.card.actions.find(({ id }) => id === saved.answered.button.id)?.until;
  return until?.kind === "date" ? until.at : undefined;
}
