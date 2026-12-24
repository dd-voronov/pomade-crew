// When the engine may have kept the work of a task. It closes the task first and saves its work after that, and then
// writes a line about it on the task, which is closed by then.

import type { RunningGroup } from "./engines.ts";

/** Whether an engine's news is a line on a task that is closed. */
export function closedTaskNews(running: readonly { group: Pick<RunningGroup["group"], "id">; engine: { cards: Pick<RunningGroup["engine"]["cards"], "taskOf"> } }[], groupId: string, channel: string, payload: unknown): boolean {
  if (channel !== "inf:event") return false;
  const { type, taskId } = (payload ?? {}) as { type?: unknown; taskId?: unknown };
  if (type !== "task_event" || typeof taskId !== "string") return false;
  return running.find(({ group }) => group.id === groupId)?.engine.cards.taskOf(taskId)?.closed === true;
}
