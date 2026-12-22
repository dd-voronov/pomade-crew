// A "Not until…" button: its press answers the card, and Crew raises the same card again at the time the
// button names, or once the task it names has closed. The card's file says all of it, so nothing else has to be
// kept. It runs in the browser too.

import type { SavedCard } from "pomade-kit/cards";

const untilOf = (saved: SavedCard) => (saved.state === "answered" ? saved.card.actions.find(({ id }) => id === saved.answered.button.id)?.until : undefined);

/** When an answered card comes back; undefined unless the button pressed on it puts it off to a time. */
export function comesBackAt(saved: SavedCard): number | undefined {
  const until = untilOf(saved);
  return until?.kind === "date" ? until.at : undefined;
}

/** The id of the task whose close brings an answered card back; undefined unless the button pressed waits for one. */
export function comesBackAfter(saved: SavedCard): string | undefined {
  const until = untilOf(saved);
  return until?.kind === "close" ? until.task : undefined;
}
