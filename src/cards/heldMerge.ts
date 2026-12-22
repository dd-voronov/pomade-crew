// A merge card whose branch is not what it shows: Crew takes its Merge off and says why in a line on top of the
// body, which keeps the Merge for when the branch is what the card shows again. The line's form, and the words
// for a newer commit, are Infinitary's (upstream `src/core/orchestrator/settleCardFacts.ts`, `heldLine`).

import { type Card, mergeEffectOf } from "pomade-kit/cards";

import { MERGE_HELD_MARK } from "../process/local/shared/cards.ts";
import { mergeHeldCommitted } from "../process/local/shared/i18n/messages.generated.ts";
import { escapeCardText } from "../process/ported/core/orchestrator/cardText.ts";
import { HELD_LINE, heldMerges } from "../process/ported/shared/mergeHeld.ts";
import type { MergeOffer } from "../tasks/record.ts";

export type HeldWhy = NonNullable<MergeOffer["held"]>["why"];

const HELD_WORDS: Readonly<Record<HeldWhy, () => string>> = {
  committed: mergeHeldCommitted,
  uncommitted: () => "This task's worktree has changes that are not committed. Merge returns when this card shows them in a commit, or when they are gone.",
  gone: () => "This task's branch is gone, so there is nothing to merge.",
};

/** The card with its Merge held; undefined for one that offers none. */
export function withMergeHeld(card: Card, why: HeldWhy): Card | undefined {
  const merges = heldMerges(card.body) ?? card.actions.filter((action) => mergeEffectOf(action) !== undefined);
  if (merges.length === 0) return undefined;
  const line = `<p class="inf-panel" ${MERGE_HELD_MARK}="${escapeCardText(JSON.stringify(merges))}"><strong>${escapeCardText(HELD_WORDS[why]())}</strong></p>`;
  return { ...card, body: `${line}${card.body.replace(HELD_LINE, "")}`, actions: card.actions.filter((action) => mergeEffectOf(action) === undefined) };
}

/** The card with the Merge it held; undefined for one that holds none. */
export function withMergeBack(card: Card): Card | undefined {
  const merges = heldMerges(card.body);
  return merges && { ...card, body: card.body.replace(HELD_LINE, ""), actions: [...card.actions, ...merges] };
}
