// What a card's times are, from the facts kept of it: its file, and the spans in which it was in front of the Owner
// (`<card-id>.reviews.<mac>.jsonl` beside it). Sums are computed here and stored nowhere.

import type { SavedCard } from "pomade-kit/cards";

/** A time the card was in front of the Owner, without a break. */
export type ReviewSpan = { from: number; to: number };

/** `whole`: they are kept since the card was raised. A card from before Crew kept them has only the later ones. */
export type CardReviews = { whole: boolean; spans: readonly ReviewSpan[] };

/** Milliseconds throughout. `null` is what was not recorded, or has not come yet: `whole` tells the two apart. */
export type CardTimes = {
  raisedAt: number;
  firstShownAt: number | null;
  /** When its last answer was given; null for a card that waits or was withdrawn. */
  answeredAt: number | null;
  /** How long it was in front of the Owner. */
  reviewing: number | null;
  whole: boolean;
};

/** How long the spans last within a time; what two of them share counts once. */
export function reviewedMs(spans: readonly ReviewSpan[], from = -Infinity, to = Infinity): number {
  let total = 0;
  let counted = from;
  for (const span of [...spans].sort((a, b) => a.from - b.from)) {
    const [start, end] = [Math.max(span.from, counted), Math.min(span.to, to)];
    if (end <= start) continue;
    total += end - start;
    counted = end;
  }
  return total;
}

export function cardTimes(saved: SavedCard, { whole, spans }: CardReviews): CardTimes {
  return {
    raisedAt: saved.card.createdAt,
    firstShownAt: whole && spans.length > 0 ? Math.min(...spans.map(({ from }) => from)) : null,
    answeredAt: saved.state === "answered" ? saved.answered.at : null,
    reviewing: whole || spans.length > 0 ? reviewedMs(spans) : null,
    whole,
  };
}
