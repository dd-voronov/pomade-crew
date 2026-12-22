// Why a text has not reached a task's crewmate yet, and why a crewmate was not stopped, for the agent that asked.

import type { DeliveryWait } from "../cards/api.ts";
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

/** Why a crewmate is still in its tab. */
export type StaysWhy = "working" | "needs-you" | "draft" | "not-yours" | "no-pomade" | "not-ready" | "failed";

export const STAYS_WORDS: Readonly<Record<StaysWhy, (tabTitle: string, key: string) => string>> = {
  working: (_tab, key) => `It is on a turn, and Pomade ends no agent at work. Wait until the turn ends, or have the Owner interrupt it in its tab, and run \`${TASK_COMMAND} stop ${key}\` again.`,
  "needs-you": (_tab, key) => `It waits for the Owner in its terminal. Once they answered it there and its turn is over, run \`${TASK_COMMAND} stop ${key}\` again.`,
  draft: (_tab, key) => `Its input box holds text the Owner has not sent. Once they sent or cleared it, run \`${TASK_COMMAND} stop ${key}\` again.`,
  "not-yours": (tab) => `Crew did not open the tab "${tab}" it is in, so the Owner has to close that tab.`,
  "no-pomade": () => "Crew is not connected to Pomade.",
  "not-ready": () => "Pomade is still opening its tabs. Try again in a moment.",
  failed: () => "Pomade did not end its session. Try again in a moment.",
};
