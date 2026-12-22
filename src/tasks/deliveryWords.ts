// Why a text has not reached a task's crewmate yet, for the agent that sent it.

import type { DeliveryWait } from "../cards/api.ts";

export const MESSAGE_WAIT_WORDS: Readonly<Record<DeliveryWait, string>> = {
  sending: "It is being sent.",
  "no-pomade": "Crew is not connected to Pomade.",
  "not-ready": "Pomade is still opening its tabs.",
  "no-agent": "Crew does not know the task's crewmate.",
  closed: "The crewmate's session is not open in any tab.",
  exited: "The crewmate is not running. The message is sent when its session is resumed.",
  "needs-you": "The crewmate waits for the Owner in its terminal.",
  "other-session": "The crewmate's tab is on another session now.",
  draft: "The crewmate's input box holds text the Owner has not sent.",
  failed: "Pomade refused the message. Crew tries again.",
};
