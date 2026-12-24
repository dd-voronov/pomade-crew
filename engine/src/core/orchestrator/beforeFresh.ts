import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";

/** What says which conversation a thing of the past belongs to. */
export type FreshReach = {
  settings: { getFirstmateFreshSince(): number };
  tasks: { get(taskId: string): Pick<TaskRecord, "status"> | undefined };
};

/**
 * Whether the first mate's conversation may be told of something that
 * happened at `at`: all of its own time, and of the time before it was begun
 * anew only what is on a task still open. What was closed, read, answered or
 * said before belongs to the conversation that ended.
 */
export function isOfThisConversation(
  { settings, tasks }: FreshReach,
  at: number,
  taskId: string | undefined,
): boolean {
  if (at >= settings.getFirstmateFreshSince()) return true;
  const task = taskId === undefined ? undefined : tasks.get(taskId);
  return task !== undefined && !TaskService.isClosed(task);
}
