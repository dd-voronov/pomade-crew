// A task that is filed and not started: why it cannot start now, and its brief, which says what was asked until a
// start gives the crewmate the whole one.

import { withAppToolWords, withSeatWords } from "../process/ported/core/axi/appToolWords.ts";
import { PORTED_WORDS as START } from "../process/ported/core/orchestrator/hostOps.ts";
import { renderFollowupBrief, renderIntentBrief, renderResultShapeSection } from "../process/ported/core/orchestrator/intentBrief.ts";
import type { FoundIn } from "../tasks/crewmateTexts.ts";
import { taskFolderOf, type TaskRecord } from "../tasks/record.ts";
import type { TaskFiles } from "./taskFiles.ts";
import type { TaskIndex } from "./taskIndex.ts";
import { startWaits, taskOfId } from "./taskWaits.ts";

export const BRIEF_FILE = "brief.md";

/** What the ported words read of a task. */
export const saidOf = ({ id, key, title, status }: TaskRecord) => ({ id, key, title, status });

export const handleOf = ({ key, title }: Pick<TaskRecord, "key" | "title">): string => `${key} "${title}"`;

/** Why the task cannot start now, for the agent that asks; undefined when it can. */
export function startRefusal(files: TaskFiles, index: TaskIndex, task: TaskRecord, isStarting: boolean): string | undefined {
  const handle = handleOf(task);
  return withSeatWords(
    () => true,
    () => {
      if (isStarting) return START.startUnderWay({ handle });
      if (task.status !== "open") return START.startNotOpen({ handle, record: saidOf(task), audience: "tool" });
      const blockers = startWaits(files, index, task);
      if (blockers.length === 0) return undefined;
      const waits = START.startWaits({ handle, named: blockers.map((each) => `${handleOf(each)}${each.status === "dropped" ? " (dropped)" : ""}`) });
      const dropped = blockers.filter(({ status }) => status === "dropped");
      if (dropped.length === 0) return START.startWaitsOpen({ waits });
      return START.startWaitsDropped({
        waits,
        plural: (list) => (list.length === 1 ? "" : "s"),
        dead: dropped.map(saidOf),
        edges: dropped.map(({ key }) => `blocks ${key} -> ${task.key}`).join(", "),
        rest: dropped.length < blockers.length ? "; it can start once the rest is done" : "",
      });
    },
  );
}

/** The task whose crewmate found this one, and why it is needed; undefined for a task that is no follow-up. */
export function foundIn(files: TaskFiles, index: TaskIndex, task: TaskRecord): FoundIn | undefined {
  const filed = files.history(taskFolderOf(task)).find((event) => event.kind === "filed");
  if (filed?.kind !== "filed") return undefined;
  const origin = task.discoveredFrom === undefined ? undefined : taskOfId(files, index, task.discoveredFrom);
  return { why: filed.why, originKey: filed.origin, originTitle: origin?.title ?? filed.origin };
}

/** Writes the brief of a task nobody has started. */
export function putFiledBrief(files: TaskFiles, index: TaskIndex, task: TaskRecord): void {
  const { intent, resultSchema } = task;
  const delivery = task.inFolder ? undefined : task.delivery;
  const found = foundIn(files, index, task);
  const text = withAppToolWords("commands", () =>
    [
      found ? renderFollowupBrief({ goal: intent.goal, why: found.why, filedBy: "a crewmate", originTitle: found.originTitle, originKey: found.originKey }, delivery) : renderIntentBrief(intent, delivery),
      ...(resultSchema ? [renderResultShapeSection(resultSchema)] : []),
    ].join("\n\n"),
  );
  files.putText(taskFolderOf(task), BRIEF_FILE, text);
}
