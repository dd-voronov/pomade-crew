// The texts that pause a crewmate and send it on, and what the agent that asked is answered. Each text to a crewmate
// opens with Crew's line; the note on a turn that a restart cut short is Infinitary's, but for its first words: there the
// message it was on is sent again.

import { RESTART_REPLAY_NOTE } from "../process/ported/core/orchestrator/wakes.ts";
import type { HeldState } from "./held.ts";
import { crewmateLine } from "./newsTexts.ts";
import type { TaskRecord } from "./record.ts";
import { TASK_COMMAND } from "./taskCall.ts";

type Named = Pick<TaskRecord, "key">;

export const pauseText = ({ key }: Named): string =>
  `${crewmateLine(key)}\n\nThis task is paused. Finish the step you are on so that nothing is left half done, start no other, leave nothing running that would wake you, and end your turn. You owe no report. Do nothing more until the next message: that one sends you on.`;

/** Sends a crewmate on. `cut`: a turn of its was cut short when its session ended. */
export function continueText({ key, inFolder }: Named & Pick<TaskRecord, "inFolder">, held: { state: HeldState; cut?: boolean } | undefined): string {
  return `${crewmateLine(key)}\n\n${wordsFor(held, inFolder ? "the files you changed" : "your worktree and branch")}`;
}

function wordsFor(held: { state: HeldState; cut?: boolean } | undefined, work: string): string {
  switch (held?.state) {
    case "pausing":
    case "paused":
      return held.cut ? AFTER_RESTART : "The pause is over. Carry on with your task from where you stopped.";
    case "cut-off":
      return held.cut
        ? AFTER_RESTART
        : "The app was closed while you waited for something, and is open again. What you had left running in your terminal has ended. Check how what you waited for stands, and carry on with your task.";
    case "stopped":
    case "broken":
    case undefined:
      return `Your session had ended, and is open again. Before you repeat a step, check what already took effect - ${work}, a card you showed, anything you started. Then carry on with your task from where you stopped.`;
  }
}

const SENT_AGAIN = "Delivered again after a restart: the app closed - a quit or a crash - while your turn on the message below was running, so that turn may";
if (!RESTART_REPLAY_NOTE.startsWith(SENT_AGAIN)) throw new Error("the ported note on a restart begins otherwise");
const AFTER_RESTART = `The app closed - a quit or a crash - in the middle of your last turn, which may${RESTART_REPLAY_NOTE.slice(SENT_AGAIN.length)}\n\nThe message you were on is above in this conversation and is not repeated. Carry on with your task from where you stopped.`;

/** Why a call to pause a crewmate or send it on did nothing; each begins with what did not happen. */
export const STEER_REFUSALS = {
  noPomade: "Nothing was changed. Crew is not connected to Pomade.",
  noCrewmate: ({ key }: Named, status: string): string => `Nothing was changed. Task ${key} is ${status} and has no crewmate at work.`,
  landing: ({ key }: Named): string => `Nothing was changed. Crew is carrying out the captain's choice on a card of ${key}.`,
  notRunning: ({ key }: Named): string => `Nothing was paused. The crewmate of ${key} is not running, and does nothing until it is sent on with \`${TASK_COMMAND} continue ${key}\`.`,
  working: ({ key }: Named): string => `Nothing was changed. The crewmate of ${key} is at work already.`,
  idle: ({ key }: Named): string => `Nothing was changed. The crewmate of ${key} is not held: its session is open and idle. Give it work with \`${TASK_COMMAND} send ${key} "<text>"\`.`,
  notBack: ({ key }: Named, why: string): string => `The crewmate of ${key} was not sent on. ${why}`,
  noGroup: (group: string): string => `Nothing was changed. There is no group ${group}.`,
  severalGroups: (group: string, ids: readonly string[]): string => `Nothing was changed. ${ids.length} groups are called ${group}: name one by its id, ${ids.join(", ")}.`,
} as const;
