// The words about a Group Leader that the Owner reads: what it does now, and why it has not got what they wrote.

import type { AgentTabState } from "pomade-kit/protocol";

import type { DeliveryWait } from "../cards/api.ts";

export const MATE_WAIT_WORDS: Readonly<Record<DeliveryWait, string>> = {
  sending: "It is being sent.",
  "no-pomade": "Crew is not connected to Pomade.",
  "not-ready": "Pomade is still opening its tabs.",
  "no-agent": "Its session is being opened.",
  closed: "Its session is being opened.",
  exited: "Its session is being opened.",
  "needs-you": "The Group Leader waits for you in its terminal.",
  "other-session": "Its session is being opened.",
  draft: "The Group Leader's input box holds text you have not sent.",
  held: "Pomade was closed before the Group Leader got it. It goes with your next message.",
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
};

export function doingWords({ known, state, opening, cutOff, newsWaits }: Doing): string {
  if (opening) return "starting";
  const doing = cutOff ? "cut off when Pomade quit" : state !== undefined ? DOING[state] : known ? "not running" : "starts with your first message";
  return newsWaits ? `${doing} · reads the news of its crew with your next message` : doing;
}

/** Before why it has not got what sends it on, for the Owner. */
export const NOT_SENT_ON = "The Group Leader was not sent on yet.";

export const MATE_REFUSALS = {
  blank: "The message is blank.",
  tooLong: (most: number): string => `The message is longer than ${most} characters. Put the long part in a file and name the file.`,
  noGroup: "Pomade does not have this group any more.",
  nothingToEnd: "The Group Leader has no conversation to put away yet.",
  onTurn: "The Group Leader is in the middle of a turn. Try again when it is done.",
  noPomade: "Crew is not connected to Pomade. Try again in a moment.",
} as const;
