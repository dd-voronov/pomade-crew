import type { Card } from "pomade-kit/cards";

import { heldMerges } from "../../process/ported/shared/mergeHeld";
import { declineButtonOf, noteButtonOf } from "../../cards/answerButtons";

export type FooterButton = {
  id: string;
  label: string;
  look: "plain" | "primary" | "danger" | "ghost";
  hint?: string;
  /** It sends nothing while a question the card needs answered has no answer. */
  waits?: boolean;
};

const DECLINE_HINT = "Answer that you will not decide this now; the agent goes on without it";

/**
 * A card's buttons: the quiet ways out at the left, then the card's own at the right, the one it recommends
 * last. A decision with no way to say no gets the app's Decline, a note one "Got it". As in Infinitary, only the
 * default waits for the questions a card needs answered; the others send whatever is picked.
 */
export function footerButtons(card: Pick<Card, "author" | "actions" | "noteDone"> & { body?: string }): { quiet: FooterButton[]; own: FooterButton[] } {
  const done = noteButtonOf(card, card.noteDone?.closesTask);
  if (done) return { quiet: [], own: [{ ...done, look: "primary" }] };
  // A merge card whose Merge is held is asked for no other choice meanwhile.
  const decline = heldMerges(card.body) ? undefined : declineButtonOf(card);
  const quiet: FooterButton[] = decline ? [{ ...decline, look: "ghost", hint: DECLINE_HINT }] : [];
  const own: FooterButton[] = [];
  let recommended: FooterButton | undefined;
  for (const { id, label, variant, danger, default: isDefault } of card.actions) {
    const destroys = danger === true || variant === "danger";
    const main = isDefault === true || variant === "primary";
    const button: FooterButton = { id, label, look: destroys ? "danger" : main && !recommended ? "primary" : "plain", ...(isDefault === true ? { waits: true } : {}) };
    if (main && !recommended) recommended = button;
    else if (variant === "ghost") quiet.push({ ...button, look: "ghost" });
    else own.push(button);
  }
  return { quiet, own: recommended ? [...own, recommended] : own };
}
