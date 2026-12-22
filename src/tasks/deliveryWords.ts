// Why a text has not reached a task's crewmate yet, and why a crewmate was not ended, for the agent that asked.

import type { DeliveryWait } from "../cards/api.ts";
import type { StaysWhy, StopStaysWhy } from "./stays.ts";
import { TASK_COMMAND } from "./taskCall.ts";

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
  held: `The crewmate is paused, was stopped or was cut off. It reads the message once it is sent on with \`${TASK_COMMAND} continue <task>\`.`,
  failed: "Pomade refused the message. Crew tries again.",
};

/** Why a crewmate that rests with its work done could not be ended. */
export const STAYS_WORDS: Readonly<Record<StaysWhy, (tabTitle: string, key: string) => string>> = {
  working: (_tab, key) => `It is at work. Wait until its turn ends, or end it now with \`${TASK_COMMAND} stop ${key}\`.`,
  "needs-you": (_tab, key) => `It waits for the Owner in its terminal. Wait until they answered it there and its turn is over, or end it now with \`${TASK_COMMAND} stop ${key}\`.`,
  draft: () => "Its input box holds text the Owner has not sent. They have to send it or clear it first.",
  "not-yours": (tab) => `Crew did not open the tab "${tab}" it is in, so the Owner has to close that tab.`,
  "no-pomade": () => "Crew is not connected to Pomade.",
  "not-ready": () => "Pomade is still opening its tabs. Try again in a moment.",
  failed: () => "Pomade did not end its session. Try again in a moment.",
};

const again = (key: string): string => `run \`${TASK_COMMAND} stop ${key}\` again`;

/** Why it was not stopped. */
export const STOP_STAYS_WORDS: Readonly<Record<StopStaysWhy, (tabTitle: string, key: string) => string>> = {
  ...STAYS_WORDS,
  working: (_tab, key) => `Its turn did not end in time. In a moment, ${again(key)}.`,
  "needs-you": (_tab, key) => `It waits for the Owner at a prompt in its terminal that Crew does not answer for them. Once they answered it, ${again(key)}.`,
  draft: (_tab, key) => `Its input box holds text the Owner has not sent. Once they sent or cleared it, ${again(key)}.`,
  background: (_tab, key) => `Something it started still runs in the background, and Pomade does not end that with the session. Once it is over, or the Owner ended it in its terminal, ${again(key)}.`,
};
