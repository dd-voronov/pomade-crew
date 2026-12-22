// Why an answer, or what the Owner wrote under a card, has not reached its agent yet, for the Owner.

import type { DeliveryWait } from "./api.ts";

export const DELIVERY_WORDS: Readonly<Record<DeliveryWait, string>> = {
  sending: "It is being sent.",
  "no-pomade": "Crew is not connected to Pomade.",
  "not-ready": "Pomade is still opening its tabs.",
  "no-agent": "Crew does not know which agent wrote this card.",
  closed: "The agent's session is not open in any tab.",
  exited: "The agent is not running. It is sent when its session is resumed.",
  "needs-you": "The agent waits for you in its terminal.",
  "other-session": "The agent's tab is on another session now.",
  draft: "The agent's input box holds text you have not sent.",
  held: "The crewmate is paused or stopped. It is sent once the crewmate goes on.",
  failed: "Pomade refused it. Crew tries again.",
};
