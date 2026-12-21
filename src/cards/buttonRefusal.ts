// The buttons `emit_card` allows and Crew has nothing behind: a card with one is refused, since its press
// would do nothing. The words are for the agent, and say what to write in its place.

import type { EmitCardParams } from "pomade-kit/cards";

type Action = NonNullable<EmitCardParams["actions"]>[number];

const COMES_BACK = "Without it the press comes back to you as the captain's answer";

const NEVER_COMES = {
  close: "waits for a task to close, and Crew has no tasks.",
  event: "waits for an event, and Crew hears of none.",
  word: "waits until the captain asks for the card, and Crew has no way for them to ask.",
};

function whyNot({ effect, until }: Action): string | undefined {
  if (effect?.kind === "open") return `opens a page of the app, and Crew opens none from a card. Drop its effect and say in the body where to go. ${COMES_BACK}.`;
  if (effect?.kind === "request_write") return `asks the app to send a write, and Crew sends none. Drop its effect and give it a label. ${COMES_BACK}, and you send the write yourself.`;
  if (until === undefined || until.kind === "date") return undefined;
  return `${NEVER_COMES[until.kind]} Give its until kind date with at, an ISO time with its offset, or drop until. ${COMES_BACK}.`;
}

/** Why Crew takes no card with these buttons; undefined when each does something. */
export function buttonRefusal(actions: readonly Action[] = []): string | undefined {
  for (const action of actions) {
    const why = whyNot(action);
    if (why) return `Card refused: action "${action.id}" ${why} Nothing was shown.`;
  }
  return undefined;
}
