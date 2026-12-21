// Crew's stand-in for upstream `src/core/tasks/taskGraph.ts`, the task graph's mechanism: the settle
// refusal type the ported wakes read, and whether a task's work merged, which a side-effect task's
// brief says of each wait.

import type { TaskRecord } from "../storage/taskRecords.ts";

type SettleTaskRef = { id: string; key: string; title: string };

type SettleWay = { label: string } & (
  | { tool: "settle_task" | "update_task" | "link_tasks" | "app_change"; args: Record<string, unknown> }
  | { effect: unknown }
  | { card: { id: string; action: string } }
);

export type SettleRefusal = {
  refused: "children-open" | "waits-on" | "unlanded-work" | "autonomy-off" | "not-signed-in";
  task: SettleTaskRef;
  tasks: SettleTaskRef[];
  ways: SettleWay[];
  text: string;
};

export class TaskGraph {
  /**
   * Whether a closed task's own work merged. Upstream reads the merge from the task's consumed
   * merge approval; Crew reads it from the commit its merge made.
   */
  static workMerged(task: Pick<TaskRecord, "status" | "closedReason" | "delivery">): boolean {
    return (
      task.status === "done" &&
      (task.delivery?.mergedSha !== undefined || task.closedReason === "merged" || task.closedReason === "landed")
    );
  }
}
