// What a page says of a card, a task or a session of the way of working that is off.

import type { Sessions } from "../../engine/api";

type Words = { title: string; text: string };

/** `what` is not in what the crew has now; `off` is the way that has it, or for sessions of Crew's own may have it. */
export function notHereWords(what: "card" | "task", off: Sessions | undefined): Words {
  if (off === "terminals") return { title: `This ${what} is from the crew in Pomade’s terminals`, text: `The crew works in its own sessions now. The ${what} is kept as it was, and is here again when the crew works in terminals.` };
  const gone = what === "card" ? "Its file is gone from the cards folder." : "Its file is gone from the tasks folder, or was written by a newer Crew.";
  const title = what === "card" ? "This card is not here any more" : "This task cannot be read";
  if (off === undefined) return { title, text: gone };
  return { title: `This ${what} is not here now`, text: `The crew works in Pomade’s terminals now. A ${what} of the crew’s own sessions is kept, and is here again when it works in them.` };
}

export const CARD_OVER: Words = { title: "This card is over", text: "What it told of is not so any more." };

export const SESSION_OFF = "The crew works in Pomade’s terminals now. This session is kept, and is here again when the crew works in its own sessions.";
