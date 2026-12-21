import { type Card, NOTE_DONE_ACTION_ID, withAppDecline } from "pomade-kit/cards";

export type FooterButton = { id: string; label: string; look: "plain" | "primary" | "danger" | "ghost"; hint?: string };

/** Infinitary's word on a note's button. */
const GOT_IT = "Got it";
const DECLINE_HINT = "Answer that you will not decide this now; the agent goes on without it";

/**
 * A card's buttons: the quiet ways out at the left, then the card's own at the right, the one it recommends
 * last. A decision with no way to say no gets the app's Decline, a note one "Got it".
 */
export function footerButtons(card: Pick<Card, "author" | "actions" | "noteDone">): { quiet: FooterButton[]; own: FooterButton[] } {
  if (card.actions.length === 0) return { quiet: [], own: [{ id: NOTE_DONE_ACTION_ID, label: card.noteDone?.label ?? GOT_IT, look: "primary" }] };
  const quiet: FooterButton[] = withAppDecline(card)
    .actions.slice(card.actions.length)
    .map(({ id, label }) => ({ id, label, look: "ghost", hint: DECLINE_HINT }));
  const own: FooterButton[] = [];
  let recommended: FooterButton | undefined;
  for (const { id, label, variant, danger, default: isDefault } of card.actions) {
    const destroys = danger === true || variant === "danger";
    const main = isDefault === true || variant === "primary";
    const button: FooterButton = { id, label, look: destroys ? "danger" : main && !recommended ? "primary" : "plain" };
    if (main && !recommended) recommended = button;
    else if (variant === "ghost") quiet.push({ ...button, look: "ghost" });
    else own.push(button);
  }
  return { quiet, own: recommended ? [...own, recommended] : own };
}
