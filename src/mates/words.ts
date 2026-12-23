// The words about a first mate that the Owner reads: what it does now, and why it has not got what they wrote.

import type { AgentTabState } from "pomade-kit/protocol";

import type { DeliveryWait } from "../cards/api.ts";

export const MATE_WAIT_WORDS: Readonly<Record<DeliveryWait, string>> = {
  sending: "It is being sent.",
  "no-pomade": "Crew is not connected to Pomade.",
  "not-ready": "Pomade is still opening its tabs.",
  "no-agent": "Its session is being opened.",
  closed: "Its session is being opened.",
  exited: "Its session is being opened.",
  "needs-you": "The first mate waits for you in its terminal.",
  "other-session": "Its session is being opened.",
  draft: "The first mate's input box holds text you have not sent.",
  held: "Pomade was closed before the first mate got it. It goes with your next message.",
  failed: "Pomade refused it. Crew tries again.",
};

const DOING: Readonly<Record<AgentTabState, string>> = { working: "working", "needs-you": "waits for you in its terminal", idle: "idle", exited: "not running" };

export type Doing = {
  /** It has a conversation, open in a tab or not. */
  known: boolean;
  state: AgentTabState | undefined;
  opening: boolean;
  /** Pomade quit in the middle of its turn. */
  cutOff: boolean;
  /** Its crew has news that only the Owner's next act takes to it. */
  newsWaits: boolean;
  /** A new conversation is on its way: the one there is writes its summary, the new one opens, or both wait for the Owner's next act. */
  fresh?: "summary" | "opens" | "held" | undefined;
  /** Why the last Start fresh came to nothing. */
  notFresh?: string | undefined;
};

export function doingWords({ known, state, opening, cutOff, newsWaits, fresh, notFresh }: Doing): string {
  if (fresh === "opens") return "starting a new conversation";
  if (fresh === "summary") return "writing a summary for a new conversation";
  if (opening) return "starting";
  const doing = cutOff ? "cut off when Pomade quit" : state !== undefined ? DOING[state] : known ? "not running" : "starts with your first message";
  if (fresh === "held") return `${doing} · starts fresh with your next message`;
  const words = newsWaits ? `${doing} · reads the news of its crew with your next message` : doing;
  return notFresh === undefined ? words : `${words} · did not start fresh: ${notFresh}`;
}

/** Before why it has not got what sends it on, for the Owner. */
export const NOT_SENT_ON = "The first mate was not sent on yet.";

/** Why what comes meanwhile has not gone. */
export const FRESH_WAITS = "It goes to the new conversation, once the first mate has written its summary.";

export const MATE_REFUSALS = {
  blank: "The message is blank.",
  tooLong: (most: number): string => `The message is longer than ${most} characters. Put the long part in a file and name the file.`,
  noGroup: "Pomade does not have this group any more.",
  nothingToFold: "The first mate has no conversation to start fresh from yet.",
  freshAlready: "The first mate is starting a new conversation already.",
  noPomade: "Crew is not connected to Pomade. Try again in a moment.",
} as const;
