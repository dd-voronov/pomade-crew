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
    line: ` Its worktree is ${worktree}, on branch ${branch}.${modelTexts.runsOn(runsOn)}${pulled === undefined ? "" : mainTexts.pulledFirst(pulled)}`,
  });
}

export function sentWords(sent: Extract<SendAnswer, { status: "delivered" | "waiting" }>): string {
  const params = { task_id: sent.key };
  return sent.status === "delivered" ? PORTED_WORDS.steered({ params }) : `${PORTED_WORDS.steerSending({ params })} ${sent.reason}`;
}
