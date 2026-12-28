// The buttons a card gets from the app, beside the ones its author gave it: Decline on a decision with no
// way to say no of its own, and a note's one button. Their ids are the ones pomade-kit's `answerCardFile`
// accepts. It runs in the browser too.

import { type Card, withAppDecline } from "pomade-kit/cards";

import { ANSWER_DONE_LABEL, NOTE_DONE_ACTION_ID, NOTE_GOT_IT_LABEL } from "../process/ported/shared/cardLeave.ts";

export type AppButton = { id: string; label: string };

/** The app's Decline, for a card that takes one: a decision with no way to say no of its own, but for a team lead's test card. */
export function declineButtonOf(card: Pick<Card, "author" | "actions">): AppButton | undefined {
  // Words under a team lead's test card say what is wrong; the engine takes no Decline on it.
  if (card.actions.some(({ effect }) => effect?.kind === "host" && (effect as { op?: unknown }).op === "owner-tested")) return undefined;
  const added = withAppDecline(card).actions[card.actions.length];
  return added && { id: added.id, label: added.label };
}

/**
 * A note's button; undefined for a card that asks something. `closesTask`: the note is the saved answer of a
 * task its press closes, so it says "Done" and not "Got it".
 */
export function noteButtonOf(card: Pick<Card, "actions">, closesTask = false): AppButton | undefined {
  if (card.actions.length > 0) return undefined;
  return { id: NOTE_DONE_ACTION_ID, label: closesTask ? ANSWER_DONE_LABEL : NOTE_GOT_IT_LABEL };
}
