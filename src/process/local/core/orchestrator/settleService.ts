// Crew's stand-in for how a task's status is said, which the ported refusals of a start and a settle read from
// upstream `src/core/orchestrator/settleService.ts`. Settling a task is mechanism.

import type { TaskRecord } from "../storage/taskRecords.ts";

export function describeStatus({ status, closedReason }: TaskRecord): string {
  if (status === "open") return "queued";
  return closedReason ?? status ?? "";
}
