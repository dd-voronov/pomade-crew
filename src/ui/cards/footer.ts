import { type Card, settleEffectOf } from "pomade-kit/cards";

import { heldMerges } from "../../process/ported/shared/mergeHeld";
import { declineButtonOf, isTested, noteButtonOf } from "../../cards/answerButtons";

export type FooterButton = {
  id: string;
  label: string;
  look: "plain" | "primary" | "danger";
  hint?: string;
  /** It sends nothing while a question the card needs answered has no answer. */
  waits?: boolean;
  /** The app's way out, Decline or Discard: in a foot of two lines it stands with what sends, and the author's stand together. */
  wayOut?: boolean;
};

const CRITIQUE_HINT = "Another agent reads the plan and says what is weak in it. The card stays open";
const TESTED_HINT = "The team lead closes the ticket and ends";
const DECLINE_HINT = "Answer that you will not decide this now; the agent goes on without it";

/**
 * A card's buttons in a row: the quiet ways out, then the card's own, the one it recommends last. A decision with no
 * way to say no gets the app's Decline, a note one "Got it". As in Infinitary, only the default waits for the questions
 * a card needs answered; the others send whatever is picked.
 */
export function footerButtons(card: Pick<Card, "author" | "actions" | "noteDone"> & { body?: string }): FooterButton[] {
  const done = noteButtonOf(card, card.noteDone?.closesTask);
  if (done) return [{ ...done, look: "primary" }];
  // A merge card whose Merge is held is asked for no other choice meanwhile.
  const decline = heldMerges(card.body) ? undefined : declineButtonOf(card);
  const quiet: FooterButton[] = decline ? [{ ...decline, look: "plain", hint: DECLINE_HINT, wayOut: true }] : [];
  const own: FooterButton[] = [];
  let recommended: FooterButton | undefined;
  for (const action of card.actions) {
    const { id, label, variant, danger, default: isDefault } = action;
    const destroys = danger === true || variant === "danger";
    const main = isDefault === true || variant === "primary";
    const button: FooterButton = { id, label, look: destroys ? "danger" : main && !recommended ? "primary" : "plain", ...(isDefault === true ? { waits: true } : {}), ...(settleEffectOf(action) ? { wayOut: true } : {}), ...(action.critique ? { hint: CRITIQUE_HINT } : isTested(action) ? { hint: TESTED_HINT } : {}) };
    if (main && !recommended) recommended = button;
    else (variant === "ghost" ? quiet : own).push(button);
  }
  return [...quiet, ...own, ...(recommended ? [recommended] : [])];
}
