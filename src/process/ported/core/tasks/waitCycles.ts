import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";

export type WaitGraph = {
  get(id: string): TaskRecord | undefined;
  graph: { blockers(id: string): TaskRecord[]; children(id: string): TaskRecord[] };
};

/**
 * The refusal's words, served to the first mate and the crew alike
 * (INF-3167, the captain's choice A): every wait holds the waiter's start
 * and merge until the other task closes, and a task waits on its own
 * parts, so the loop is repaired by reshaping the work, never by a wait
 * that holds nothing. Two repairs of failing checks keep the one-owner way.
 */
export function waitCycleWords(tasks: Pick<WaitGraph, "get">, path: string[]): string {
  return `Circular wait: ${path.map((id) => tasks.get(id)?.key || id).join(" → ")}. A task waits on its own open parts until they close, and every wait holds the waiter until the other task closes. Report this loop to the first mate: when only part of a task gives what the waiter needs, split that part into its own task, or fold the waiter into the task it waits on; remove a wait only when it names the wrong task. Two repairs of failing checks keep one existing owner, who combines attributed patches, verifies the combined version and reconciles after merge. No wait recorded or repair attempt spent; failing checks still prevent merging.`;
}
