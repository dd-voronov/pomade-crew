// What the command answers for a start and a message, in Infinitary's words; the sentences on the worktree,
// on what the crewmate runs on and on why a message waits are Crew's.

import { PORTED_WORDS } from "../process/ported/core/pi/crewTools.ts";
import type { SendAnswer, StartAnswer } from "./api.ts";
import { mainTexts } from "./mainTexts.ts";
import { modelTexts } from "./modelTexts.ts";

export function startedWords({ id, key, title, branch, worktree, runsOn, pulled }: Extract<StartAnswer, { status: "started" }>): string {
  return PORTED_WORDS.recordedTask({
    taskId: id,
    named: PORTED_WORDS.namedTask({ key, title }),
    shape: undefined,
    review: undefined,
    line: `${branch === undefined ? ` It works in the project's folder itself, ${worktree}: there is no worktree and no branch, and nothing to merge.` : ` Its worktree is ${worktree}, on branch ${branch}.`}${modelTexts.runsOn(runsOn)}${pulled === undefined ? "" : mainTexts.pulledFirst(pulled)}`,
  });
}

/** A start that waits for the project's folder. */
export const queuedWords = ({ key, title, folder, reason }: Extract<StartAnswer, { status: "queued" }>): string =>
  `Recorded ${key} "${title}". It has no crewmate yet: this project has no git, so one crewmate at a time works in its folder, ${folder}, and only while no other agent is at work there. ${reason} Crew starts it by itself when the folder is free. Do not wait for it and do not start it again; if you are at work in that folder yourself, end your turn.`;

export function sentWords(sent: Extract<SendAnswer, { status: "delivered" | "waiting" }>): string {
  const params = { task_id: sent.key };
  return sent.status === "delivered" ? PORTED_WORDS.steered({ params }) : `${PORTED_WORDS.steerSending({ params })} ${sent.reason}`;
}
